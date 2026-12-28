// Sample data with the same shape as public.app_activity(), for demo mode and tests.
export function DEMO(now) {
  const t = (h) => (h == null ? null : new Date(now - h * 3600000).toISOString());
  return {
    generated_at: t(0),
    apps: [
      { key: 'krarim', users: [{ name: 'Nicolai', last_seen: t(30) }, { name: 'Sisse', last_seen: t(31) }],
        stats: { events_total: 4, events_7d: 0, items_total: 0, items_7d: 0, items_done_7d: 0, responses_7d: 0, changes_24h: 0 }, last_activity: t(380) },
      { key: 'kririm', users: [{ name: 'Michaella', last_seen: t(5) }, { name: 'Christian', last_seen: t(31) }],
        stats: { events_total: 5, events_7d: 1, items_total: 11, items_7d: 2, items_done_7d: 3, responses_7d: 0, changes_24h: 2 }, last_activity: t(6) },
      { key: 'rimmens', users: [{ name: 'Nicolai', last_seen: t(10) }, { name: 'Joan', last_seen: t(48) }, { name: 'Anders', last_seen: t(250) }],
        stats: { events_total: 9, events_7d: 0, items_total: 0, items_7d: 0, items_done_7d: 0, responses_7d: 15, changes_24h: 0 }, last_activity: t(51) },
      { key: 'rimbak', users: [{ name: 'Anders', last_seen: t(25) }, { name: 'Tom', last_seen: null }],
        stats: { events_total: 3, events_7d: 0, responses_7d: 3, changes_24h: 0 }, last_activity: t(90) },
      { key: 'amr', users: [{ name: 'Anders', last_seen: t(25) }],
        stats: { jobs: 9, entries_total: 8, entries_7d: 8, changes_24h: 1 }, last_activity: t(3) },
      { key: 'automater', users: [{ name: 'Onterra', last_seen: t(53) }],
        stats: { visits_total: 23, products_active: 89 }, last_activity: null },
      { key: 'zwei', users: [{ name: 'Zwei (fælles konto, alle ansatte)', last_seen: t(12) }, { name: 'Alex', last_seen: t(70) }],
        stats: { drinks_total: 41, drinks_new_7d: 0, drinks_changed_7d: 1, changes_24h: 0 }, last_activity: t(70), last_change_by: 'Alex' },
      { key: 'ntraening', users: [{ name: 'Nicolai', last_seen: t(30) }],
        stats: { saves_7d: 1 }, last_activity: t(150) },
    ],
  };
}

// Same shape as public.craftoria_status().
export function DEMO_SERVER(now) {
  const s = Math.floor(now / 1000);
  return {
    now: new Date(now).toISOString(),
    reported_at: new Date(now - 20000).toISOString(),
    data: {
      state: 'online', started_at: s - 8000, restarts: 0,
      players: { online: 2, max: 20, names: ['Christian', 'Hammerfall'] },
      tick: { ms: 24.6, p95: 48.1, tps: 20, at: s - 120, slow: 0 },
      ram: { total: 16184078336, free: 5816709120 },
      disk: { used: 17174499328, free: 1847571501056 },
      machine_up_s: 8060, playit: 'running',
      backup: { state: 'ok', at: s - 5000, bytes: 3551160320, count: 1 },
      visits: [
        { n: 'Christian', in: s - 3000, out: null }, { n: 'Hammerfall', in: s - 7000, out: null },
        ...[1, 2, 3, 4, 5, 6].map((d) => ({ n: d % 2 ? 'Hammerfall' : 'Christian', in: s - d * 86400, out: s - d * 86400 + 4000 })),
      ],
    },
  };
}
