// Pure rendering: data from app_activity() in, HTML string out. No DOM, so it is testable in node.

const STAT_LABELS = {
  changes_24h: 'ændringer 24 t',
  events_7d: 'nye begivenheder 7 d',
  events_total: 'begivenheder i alt',
  responses_7d: 'svar 7 d',
  items_7d: 'nye punkter 7 d',
  items_done_7d: 'afkrydset 7 d',
  items_total: 'punkter i alt',
  entries_7d: 'nye poster 7 d',
  entries_total: 'poster i alt',
  jobs: 'jobs',
  visits_total: 'besøg i alt',
  products_active: 'aktive varer',
  saves_7d: 'gemt 7 d',
  drinks_total: 'drinks i alt',
  drinks_new_7d: 'nye drinks 7 d',
  drinks_changed_7d: 'ændrede drinks 7 d',
};

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// "lige nu", "12 min siden", "3 t siden", "2 d siden", or "ikke målt endnu".
export function ago(iso, now = Date.now()) {
  if (!iso) return 'ikke målt endnu';
  const s = Math.max(0, (now - new Date(iso).getTime()) / 1000);
  if (s < 90) return 'lige nu';
  if (s < 3600) return `${Math.round(s / 60)} min siden`;
  if (s < 86400) return `${Math.round(s / 3600)} t siden`;
  return `${Math.round(s / 86400)} d siden`;
}

// green: under 24 h, amber: under 7 days, grey: older or never.
export function heat(iso, now = Date.now()) {
  if (!iso) return 'cold';
  const h = (now - new Date(iso).getTime()) / 3600000;
  return h < 24 ? 'hot' : h < 168 ? 'warm' : 'cold';
}

export function lastSeen(app) {
  const t = (app.users || []).map((u) => u.last_seen).filter(Boolean).sort().pop();
  return t || null;
}

function card(app, meta, now) {
  const seen = lastSeen(app);
  const latest = [seen, app.last_activity].filter(Boolean).sort().pop() || null;
  const stats = Object.entries(app.stats || {})
    .filter(([k]) => STAT_LABELS[k])
    .map(([k, v]) => `<div class="stat"><b>${esc(v ?? 0)}</b><span>${esc(STAT_LABELS[k])}</span></div>`).join('');
  const users = (app.users || []).map((u) =>
    `<li class="${heat(u.last_seen, now)}"><span>${esc(u.name)}</span><time>${esc(ago(u.last_seen, now))}</time></li>`).join('');
  if (app.error) return `<article class="card cold"><header><h2><a href="${esc(meta.url)}" target="_blank" rel="noopener">${esc(meta.name)}</a></h2></header><p class="sub">Kunne ikke hente data lige nu.</p></article>`;
  return `<article class="card ${heat(latest, now)}">
  <header><h2><a href="${esc(meta.url)}" target="_blank" rel="noopener">${esc(meta.name)}</a></h2>
  <span class="pill">${esc(ago(latest, now))}</span></header>
  <p class="sub">Sidste ændring: ${esc(app.last_activity ? ago(app.last_activity, now) : 'ikke målt')} · ${(app.users || []).length} bruger${(app.users || []).length === 1 ? '' : 'e'}${app.last_change_by ? ` · sidst ændret af ${esc(app.last_change_by)}` : ''}</p>
  <div class="stats">${stats}</div>
  <details><summary>Brugere</summary><ul class="users">${users || '<li>Ingen</li>'}</ul></details>
</article>`;
}

export function renderDashboard(data, apps, unconnected, now = Date.now()) {
  const list = (data.apps || []).filter((a) => apps[a.key]);
  list.sort((a, b) => {
    const ta = [lastSeen(a), a.last_activity].filter(Boolean).sort().pop() || '';
    const tb = [lastSeen(b), b.last_activity].filter(Boolean).sort().pop() || '';
    return tb.localeCompare(ta);
  });
  const active24 = list.filter((a) => heat(lastSeen(a), now) === 'hot').length;
  const changes = list.reduce((n, a) => n + (a.stats?.changes_24h || 0), 0);
  const people = new Set(list.flatMap((a) => (a.users || []).filter((u) => heat(u.last_seen, now) === 'hot').map((u) => u.name))).size;
  const summary = `<section class="summary">
  <div class="stat"><b>${active24}/${list.length}</b><span>apps brugt 24 t</span></div>
  <div class="stat"><b>${people}</b><span>personer aktive 24 t</span></div>
  <div class="stat"><b>${changes}</b><span>ændringer 24 t</span></div>
</section>`;
  const off = unconnected.map((u) => `<li><a href="${esc(u.url)}" target="_blank" rel="noopener">${esc(u.name)}</a> <span>${esc(u.why)}</span></li>`).join('');
  return summary + list.map((a) => card(a, apps[a.key], now)).join('') +
    `<section class="off"><h3>Ikke målt</h3><ul>${off}</ul></section>` +
    `<p class="foot">Opdateret ${esc(new Date(data.generated_at || now).toLocaleTimeString('da-DK', { hour: '2-digit', minute: '2-digit' }))}. "Sidst set" er hvornår personen sidst åbnede netop den app (målt pr. app siden 29.12.2026; på Zwei er det loginnet).</p>`;
}
