"""Visit log parsing. Run on the server or any Linux machine: python3 tests/visits_test.py server/craftoria-status.py"""
import importlib.util, sys
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location('status', sys.argv[1])
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

SRV = '[Server thread/INFO] [net.minecraft.server.MinecraftServer/]: '
def line(t, text): return f'[28Dec2026 {t}.000] {text}\n'
def at(t): return int(m.log_time(f'28Dec2026 {t}.000'))
def new(): return {'at': 0, 'seen': 0, 'last': 0, 'visits': []}

log = [line('10:00:00', SRV + 'Ann joined the game'), line('10:30:00', SRV + 'Ann left the game'),
       line('10:30:10', SRV + 'Ann joined the game'), line('11:00:00', SRV + 'Ann left the game'),
       line('11:10:00', SRV + 'Ann joined the game')]
st = new(); m.scan_visits(log, st)
want = [{'n': 'Ann', 'in': at('10:00:00'), 'out': at('11:00:00')}, {'n': 'Ann', 'in': at('11:10:00'), 'out': None}]
assert st['visits'] == want, st
m.scan_visits(log, st)
assert st['visits'] == want, 'reading the same log twice changes nothing'
m.scan_visits([line('11:20:00', SRV + 'tick')], st)
m.scan_visits([line('11:25:00', '[main/INFO] [x]: ModLauncher running: args')], st)
assert st['visits'][-1]['out'] == at('11:20:00'), 'a crash ends the visit when the log went quiet'
st = new()
m.scan_visits([line('10:00:00', SRV + '<Bob> joined the game'), line('10:00:01', SRV + '<Bob> Ann joined the game'),
               line('10:00:02', SRV + '* Ann joined the game'), line('10:00:03', SRV + 'Ann joined the game')[:-1]], st)
assert st['visits'] == [], 'chat and half-written lines do not count'
print('visits: all passed')
