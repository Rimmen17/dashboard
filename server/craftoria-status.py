#!/usr/bin/env python3
"""Sends the Craftoria server's status to the App Dashboard once a minute (craftoria-status.timer).

Outgoing only: nothing listens here and nothing on the dashboard can control the server.
The key is read from ~/.config/craftoria-status/key and is only good for overwriting one row.
Run with --print to show the report without sending it.
"""
import gzip, json, os, re, socket, struct, subprocess, sys, time, urllib.request
from datetime import datetime
from pathlib import Path

URL = 'https://rdabjsryzearizqbafpu.supabase.co/rest/v1/rpc/craftoria_report'
APIKEY = 'sb_publishable_WUhWksp7U4qkCj6kh3yZUg_B6AED-Ee'  # public by design, same as the web page
HOME = Path.home()
RUN = Path(os.environ.setdefault('XDG_RUNTIME_DIR', f'/run/user/{os.getuid()}'))
KEY = HOME / '.config/craftoria-status/key'
TICK_CACHE = RUN / 'craftoria-status-tick.json'
LOG = HOME / 'craftoria/logs/latest.log'
TICK_EVERY = 290  # seconds: each measurement adds lines to the Minecraft log
SLOW_MS = 50      # above this the server cannot hold 20 ticks per second
SLOW_EVERY = 50   # after a slow reading, measure again on the next run
VISITS = HOME / '.local/state/craftoria-status/visits.json'
VISIT_GAP = 300   # back within 5 minutes counts as the same visit
VISITS_SENT = 20  # the database refuses reports over 4000 characters
VISITS_KEPT = 500


def wait(old):
    return SLOW_EVERY if old['ms'] > SLOW_MS else TICK_EVERY


def count_slow(new, old):
    """Slow readings in a row. One alone is usually just somebody logging in."""
    return (old or {}).get('slow', 0) + 1 if new['ms'] > SLOW_MS else 0


def run(*cmd):
    try:
        return subprocess.run(cmd, capture_output=True, text=True, timeout=8).stdout
    except (OSError, subprocess.TimeoutExpired):
        return ''


def show(unit, *props):
    out = run('systemctl', '--user', 'show', unit, '--timestamp=unix', *(f'-p{p}' for p in props))
    return dict(line.split('=', 1) for line in out.splitlines() if '=' in line)


def stamp(value):
    m = re.fullmatch(r'@(\d+)(?:\.\d+)?', value or '')
    return int(m[1]) if m and int(m[1]) else None


def varint(n):
    out = b''
    while True:
        b, n = n & 0x7F, n >> 7
        out += bytes([b | (0x80 if n else 0)])
        if not n:
            return out


def ping(host='127.0.0.1', port=25565, timeout=5):
    """The same status request the multiplayer list sends. None when Minecraft does not answer."""
    try:
        with socket.create_connection((host, port), timeout) as s, s.makefile('rb') as f:
            h = host.encode()
            shake = b'\0' + varint(767) + varint(len(h)) + h + struct.pack('>H', port) + b'\1'
            s.sendall(varint(len(shake)) + shake + b'\1\0')

            def read_varint():
                n = 0
                for i in range(5):
                    b = f.read(1)[0]
                    n |= (b & 0x7F) << 7 * i
                    if not b & 0x80:
                        return n
                raise ValueError('bad varint')
            read_varint(), read_varint()
            return json.loads(f.read(read_varint()))
    except (OSError, ValueError, IndexError):
        return None


def parse_tick(text):
    avg = re.findall(r'Average time per tick: ([\d.]+)', text)
    p95 = re.findall(r'P95: ([\d.]+)', text)
    if not avg or not p95:
        return None
    ms = float(avg[-1])
    return {'ms': ms, 'p95': float(p95[-1]), 'tps': round(min(20.0, 1000 / ms), 1) if ms else 20.0}


def tick(started):
    """Lag measurement every 5 minutes, every minute while slow. Only call while Minecraft is answering:
    writing to the console pipe of a stopped server would start it again."""
    try:
        old = json.loads(TICK_CACHE.read_text())
        if old['at'] < (started or 0):
            old = None  # measured before the latest restart
    except (OSError, ValueError, KeyError):
        old = None
    if old and time.time() - old['at'] < wait(old):
        return old
    try:
        pos = LOG.stat().st_size
        # No O_CREAT and non-blocking: if the pipe is gone or unread this fails instead of hanging.
        fd = os.open(RUN / 'craftoria.stdin', os.O_WRONLY | os.O_NONBLOCK)
        try:
            os.write(fd, b'tick query\n')
        finally:
            os.close(fd)
        for _ in range(16):
            time.sleep(0.5)
            with LOG.open('rb') as f:
                f.seek(pos)
                new = parse_tick(f.read().decode('utf-8', 'replace'))
            if new:
                new['at'] = int(time.time())
                new['slow'] = count_slow(new, old)
                TICK_CACHE.write_text(json.dumps(new))
                return new
    except OSError:
        pass
    return old


def backup():
    unit = show('craftoria-backup.service', 'ActiveState', 'Result')
    last_due = stamp(show('craftoria-backup.timer', 'LastTriggerUSec').get('LastTriggerUSec'))
    files = sorted((HOME / 'backups').glob('world_*.tar'), key=lambda p: p.stat().st_mtime)
    newest = files[-1].stat() if files else None
    if unit.get('ActiveState') in ('activating', 'active'):
        state = 'running'
    elif unit.get('Result') != 'success':
        state = 'failed'
    elif not newest or (last_due and newest.st_mtime < last_due):
        state = 'missing'
    else:
        state = 'ok'
    return {'state': state, 'at': int(newest.st_mtime) if newest else None,
            'bytes': newest.st_size if newest else None, 'count': len(files)}


LINE_TIME = re.compile(r'\[(\d\d[A-Z][a-z]{2}\d{4} \d\d:\d\d:\d\d\.\d+)\] ')
# The whole line must match, so a chat message cannot pass for a visit.
VISIT = re.compile(r'\[[^\]]+\] \[Server thread/INFO\] \[net\.minecraft\.server\.MinecraftServer/\]: '
                   r'(\w{1,16})(?: \(formerly known as \w{1,16}\))? (joined|left) the game\n')


def log_time(raw):
    return datetime.strptime(raw, '%d%b%Y %H:%M:%S.%f').timestamp()


def scan_visits(lines, st):
    """Adds the joins and leaves in lines to st. Lines already read earlier are skipped by their time."""
    last = None
    for line in lines:
        m = LINE_TIME.match(line)
        if not m:
            continue
        boot = 'ModLauncher running' in line
        v = None if boot else VISIT.fullmatch(line)
        if boot or v:
            at = log_time(m[1])
            if at > st['seen']:
                st['seen'] = at
                here = [x for x in st['visits'] if x['out'] is None]
                if boot:  # nobody is logged as leaving in a crash: they left when the old log went quiet
                    end = log_time(last) if last else st['last']
                    for x in here:
                        x['out'] = int(max(x['in'], min(end, at)))
                else:
                    mine = [x for x in st['visits'] if x['n'] == v[1]][-1:]
                    if v[2] == 'left':
                        if mine and mine[0]['out'] is None:
                            mine[0]['out'] = int(at)
                    elif mine and (mine[0]['out'] is None or at - mine[0]['out'] < VISIT_GAP):
                        mine[0]['out'] = None
                    else:
                        st['visits'].append({'n': v[1], 'in': int(at), 'out': None})
        last = m[1]
    if last:
        st['last'] = log_time(last)


def visits(empty, save=True):
    """The latest visits, newest first. Kept in a file of our own, because Minecraft may delete old logs."""
    now = time.time()
    try:
        st = json.loads(VISITS.read_text())
    except (OSError, ValueError):
        st = {'at': 0, 'seen': 0, 'last': 0, 'visits': []}
    logs = [(p.stat().st_mtime, p) for p in LOG.parent.glob('20*.log.gz')]
    for _, p in sorted(x for x in logs if x[0] > st['at'] - 120):
        with gzip.open(p, 'rt', encoding='utf-8', errors='replace') as f:
            scan_visits(f, st)
    if LOG.exists():
        with LOG.open(encoding='utf-8', errors='replace') as f:
            scan_visits(f, st)
    if empty:  # Minecraft itself says nobody is on; the 2 minutes spare somebody who just joined
        for x in st['visits']:
            if x['out'] is None and x['in'] < now - 120:
                x['out'] = int(now)
    st['at'] = now
    st['visits'] = st['visits'][-VISITS_KEPT:]
    if save:
        VISITS.parent.mkdir(parents=True, exist_ok=True)
        tmp = VISITS.with_suffix('.tmp')
        tmp.write_text(json.dumps(st))
        tmp.replace(VISITS)
    return st['visits'][:-VISITS_SENT - 1:-1]


def safe_visits(empty):
    try:
        return visits(empty, '--print' not in sys.argv)
    except Exception as e:  # the visit list must never stop the status itself
        print(f'<4>Visits not read: {e!r}', file=sys.stderr)
        return []


def report():
    svc = show('craftoria.service', 'ActiveState', 'ActiveEnterTimestamp', 'NRestarts')
    active = svc.get('ActiveState')
    started = stamp(svc.get('ActiveEnterTimestamp')) if active == 'active' else None
    pong = ping() if active == 'active' else None
    if pong:
        state = 'online'
    elif active == 'active':
        state = 'starting' if started and time.time() - started < 600 else 'hung'
    elif active == 'deactivating':
        state = 'stopping'
    elif active in ('failed', 'activating'):
        state = 'crashed'
    else:
        state = 'stopped'
    mem = {k: int(v.split()[0]) * 1024 for k, v in
           (line.split(':', 1) for line in Path('/proc/meminfo').read_text().splitlines())}
    disk = os.statvfs('/')
    phase = re.search(r'Phase:\s*(\S+)', run('playit', 'status'))
    players = (pong or {}).get('players') or {}
    return {
        'state': state,
        'started_at': started,
        'restarts': int(svc.get('NRestarts') or 0),
        'players': {'online': players.get('online', 0), 'max': players.get('max', 0),
                    'names': [str(p.get('name', ''))[:32] for p in players.get('sample') or []][:20]},
        'tick': tick(started) if pong else None,
        'ram': {'total': mem['MemTotal'], 'free': mem['MemAvailable']},
        'disk': {'used': (disk.f_blocks - disk.f_bfree) * disk.f_frsize, 'free': disk.f_bavail * disk.f_frsize},
        'machine_up_s': int(float(Path('/proc/uptime').read_text().split()[0])),
        'playit': phase[1] if phase else 'unknown',
        'backup': backup(),
        'visits': safe_visits(bool(pong) and not players.get('online')),
    }


def main():
    data = report()
    if '--print' in sys.argv:
        print(json.dumps(data, indent=1))
        return
    body = json.dumps({'p_key': KEY.read_text().strip(), 'p_data': data}).encode()
    req = urllib.request.Request(URL, body, {'apikey': APIKEY, 'Content-Type': 'application/json'})
    try:
        urllib.request.urlopen(req, timeout=15).read()
    except OSError as e:
        sys.exit(f'<4>Status not sent: {e}')  # the next run is a minute away


if __name__ == '__main__':
    main()
