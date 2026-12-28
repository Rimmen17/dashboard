// The Craftoria server card: craftoria_status() in, HTML string out. No DOM, so it is testable in node.
import { esc, ago } from './render.js';

const STALE_S = 180; // the server reports every minute; three missed reports = no contact

const STATES = {
  online:   ['Online', 'hot'],
  starting: ['Starter', 'warm'],
  stopping: ['Lukker ned', 'warm'],
  hung:     ['Svarer ikke', 'bad'],
  crashed:  ['Gået ned', 'bad'],
  stopped:  ['Stoppet', 'cold'],
};

const BACKUP = {
  ok:      ['OK', ''],
  running: ['Kører nu', ''],
  failed:  ['Fejlede', 'alert'],
  missing: ['Mangler', 'alert'],
};

const num = (n, d = 0) => Number(n).toLocaleString('da-DK', { minimumFractionDigits: d, maximumFractionDigits: d });
const gb = (b) => num(b / 2 ** 30, 1);

export function clock(ms, now) {
  const d = new Date(ms);
  const time = d.toLocaleTimeString('da-DK', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date(now).toDateString() ? `kl. ${time}`
    : `${d.toLocaleDateString('da-DK', { day: 'numeric', month: 'short' })} kl. ${time}`;
}

export function span(s) {
  const m = Math.max(0, Math.floor(s / 60));
  if (m < 60) return `${m} min`;
  if (m < 1440) return `${Math.floor(m / 60)} t ${m % 60} min`;
  return `${Math.floor(m / 1440)} d ${Math.floor((m % 1440) / 60)} t`;
}

const stat = (value, label, cls = '') => `<div class="stat ${cls}"><b>${esc(value)}</b><span>${esc(label)}</span></div>`;

function shell(cls, pill, body) {
  return `<article class="card server ${cls}"><header><h2>Craftoria-serveren</h2><span class="pill">${esc(pill)}</span></header>${body}</article>`;
}

// The latest visits, newest first, in a small box that scrolls. main.js keeps the scroll position on refresh.
function visitLog(visits, online) {
  if (!visits?.length) return '';
  const day = (s) => new Date(s * 1000).toLocaleDateString('da-DK', { day: 'numeric', month: 'short' });
  const time = (s) => new Date(s * 1000).toLocaleTimeString('da-DK', { hour: '2-digit', minute: '2-digit' });
  const row = (v) => {
    const here = v.out == null && online;
    const until = v.out != null ? time(v.out) : here ? 'inde nu' : '?';
    return `<li${here ? ' class="hot"' : ''}><span>${esc(v.n)}</span><time>${esc(`${day(v.in)} kl. ${time(v.in)} - ${until}`)}</time></li>`;
  };
  return `<h3 class="log-title">Seneste spillere</h3>
  <ul class="users log" id="visits" tabindex="0" aria-label="Seneste spillere">${visits.map(row).join('')}</ul>`;
}

// status: {now, reported_at, data}, null (never reported) or {error: true} (could not be fetched).
export function renderServer(status) {
  if (status?.error) return shell('cold', 'Ukendt', '<p class="sub">Kunne ikke hente serverens status lige nu.</p>');
  if (!status?.data) return shell('cold', 'Ukendt', '<p class="sub">Serveren har ikke sendt noget endnu.</p>');
  const d = status.data;
  const now = Date.parse(status.now);
  const seen = Date.parse(status.reported_at);
  const b = d.backup || {};
  const [bText, bCls] = BACKUP[b.state] || ['Ukendt', ''];
  const backup = `Seneste backup: ${b.at ? `${clock(b.at * 1000, now)} (${gb(b.bytes)} GB)` : 'ingen'}`;

  if ((now - seen) / 1000 > STALE_S) {
    return shell('bad', 'Ingen kontakt',
      `<p class="sub">Ingen kontakt siden ${esc(clock(seen, now))} (${esc(ago(status.reported_at, now))}). Maskinen er slukket, eller internettet er nede.</p>
  <p class="sub">${esc(backup)}</p>${visitLog(d.visits, false)}`);
  }

  const [text, cls] = STATES[d.state] || ['Ukendt', 'cold'];
  const online = d.state === 'online';
  const p = d.players || {};
  const names = (p.names || []).join(', ');
  const hidden = (p.online || 0) - (p.names || []).length;
  const who = !online ? '' : p.online ? names + (hidden > 0 ? `${names ? ' og ' : ''}${hidden} uden navn` : '') : 'Ingen på lige nu';
  const t = online ? d.tick : null;
  // One slow reading is a hiccup (somebody logging in); two in a row is real lag.
  const lag = t?.slow >= 2 ? 'alert' : '';
  const hiccup = t?.slow === 1 ? ', kort hak, måles igen om lidt' : '';
  const facts = [
    d.started_at && (online || d.state === 'starting') ? `Minecraft har kørt i ${span(now / 1000 - d.started_at)}` : '',
    `Maskinen har været tændt i ${span((d.machine_up_s || 0) + (now - seen) / 1000)}`,
    d.restarts ? `Minecraft er genstartet af sig selv ${d.restarts} gang${d.restarts === 1 ? '' : 'e'}` : '',
    backup,
    t ? `Lag målt ${clock(t.at * 1000, now)}${hiccup}` : '',
  ].filter(Boolean);
  return shell(cls, text, `
  ${who ? `<p class="who">${esc(who)}</p>` : ''}
  <div class="stats">
    ${online ? stat(`${p.online || 0}/${p.max || 0}`, 'spillere') : ''}
    ${t ? stat(num(t.tps, 1), 'TPS (20 er bedst)', lag) + stat(`${num(t.ms, 1)} ms`, 'pr. tick (under 50)', lag) : ''}
    ${stat(`${gb(d.ram.free)} GB`, 'RAM fri', d.ram.free < 2 ** 30 ? 'alert' : '')}
    ${stat(`${num(100 * d.disk.used / (d.disk.used + d.disk.free))} %`, 'disk brugt', d.disk.free < 50 * 2 ** 30 ? 'alert' : '')}
    ${stat(d.playit === 'running' ? 'Kører' : 'Nede', 'playit', d.playit === 'running' ? '' : 'alert')}
    ${stat(bText, 'backup', bCls)}
  </div>
  <ul class="facts">${facts.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
  ${visitLog(d.visits, online)}`);
}
