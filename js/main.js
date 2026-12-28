import { config, APPS, UNCONNECTED } from './config.js';
import { renderDashboard, esc } from './render.js';
import { renderServer } from './server.js';
import { DEMO, DEMO_SERVER } from './demo.js';

const $ = (id) => document.getElementById(id);
const demo = !config.supabaseUrl || new URLSearchParams(location.search).has('demo');
let sb = null;
let timer = null;

async function client() {
  if (sb) return sb;
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm');
  sb = createClient(config.supabaseUrl, config.supabaseAnonKey, { auth: { storageKey: config.storageKey, persistSession: true } });
  return sb;
}

function show(view) {
  $('login').hidden = view !== 'login';
  $('dash').hidden = view !== 'dash';
  $('logout').hidden = view !== 'dash' || demo;
}

async function load() {
  $('status').textContent = 'Henter…';
  try {
    let data, server;
    if (demo) {
      data = DEMO(Date.now());
      server = DEMO_SERVER(Date.now());
    } else {
      const c = await client();
      const [activity, zwei, craftoria] = await Promise.all([c.rpc('app_activity'), zweiApps(), craftoriaStatus()]);
      if (activity.error) throw activity.error;
      data = activity.data;
      data.apps = data.apps.concat(zwei);
      server = craftoria;
    }
    const scrolled = $('visits')?.scrollTop || 0;
    $('dash').innerHTML = renderServer(server) + renderDashboard(data, APPS, UNCONNECTED);
    if ($('visits')) $('visits').scrollTop = scrolled;
    $('status').textContent = demo ? 'Demo-data' : '';
  } catch (e) {
    if (e && e.code === '42501') { $('status').textContent = 'Denne konto har ikke adgang.'; await logout(); return; }
    $('status').textContent = 'Kunne ikke hente: ' + (e?.message || e);
  }
}

// A failure here shows on the server card only, the rest of the dashboard still loads.
async function craftoriaStatus() {
  const { data, error } = await (await client()).rpc('craftoria_status');
  if (error) { console.warn('Craftoria', error); return { error: true }; }
  return data;
}

// Zwei is a separate project: fetch the bridge key from Krarim, then ask Zwei. A Zwei failure
// shows as a note in the card list instead of breaking the whole dashboard.
async function zweiApps() {
  try {
    const { data: key, error } = await (await client()).rpc('zwei_key');
    if (error) throw error;
    const r = await fetch(`${config.zwei.url}/rest/v1/rpc/zwei_activity`, {
      method: 'POST',
      headers: { apikey: config.zwei.anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_key: key }),
    });
    if (!r.ok) throw new Error('Zwei svarede ' + r.status);
    return (await r.json()).apps || [];
  } catch (e) {
    console.warn('Zwei', e);
    return [{ key: 'zwei', users: [], stats: {}, last_activity: null, error: true }];
  }
}

function start() {
  show('dash');
  load();
  clearInterval(timer);
  timer = setInterval(() => { if (!document.hidden) load(); }, config.refreshSeconds * 1000);
}

async function logout() {
  clearInterval(timer);
  if (sb) await sb.auth.signOut({ scope: 'local' }); // only this device: the same login is Christian's Rimbak app
  show('login');
}

$('login').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  $('err').textContent = '';
  const name = $('name').value.trim().toLowerCase();
  const { error } = await (await client()).auth.signInWithPassword({ email: `${name}@${config.loginDomain}`, password: $('pw').value });
  if (error) { $('err').textContent = 'Forkert navn eller adgangskode'; return; }
  $('pw').value = '';
  start();
});
$('logout').addEventListener('click', logout);
$('refresh').addEventListener('click', load);
document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('dash').hidden) load(); });

(async () => {
  if (demo) return start();
  const { data } = await (await client()).auth.getSession();
  if (data.session) start(); else show('login');
})().catch((e) => { $('status').innerHTML = 'Fejl: ' + esc(e?.message || e); show('login'); });
