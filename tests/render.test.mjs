import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ago, heat, esc, lastSeen, renderDashboard } from '../js/render.js';
import { DEMO } from '../js/demo.js';
import { APPS, UNCONNECTED } from '../js/config.js';

const NOW = Date.parse('2026-12-10T12:00:00Z');
const h = (n) => new Date(NOW - n * 3600000).toISOString();

test('ago', () => {
  assert.equal(ago(null, NOW), 'ikke målt endnu');
  assert.equal(ago(h(0.01), NOW), 'lige nu');
  assert.equal(ago(h(0.5), NOW), '30 min siden');
  assert.equal(ago(h(5), NOW), '5 t siden');
  assert.equal(ago(h(50), NOW), '2 d siden');
});

test('heat thresholds', () => {
  assert.equal(heat(null, NOW), 'cold');
  assert.equal(heat(h(23), NOW), 'hot');
  assert.equal(heat(h(25), NOW), 'warm');
  assert.equal(heat(h(169), NOW), 'cold');
});

test('esc blocks html', () => {
  assert.equal(esc('<img onerror=x>'), '&lt;img onerror=x&gt;');
});

test('lastSeen picks newest, ignores null', () => {
  assert.equal(lastSeen({ users: [{ last_seen: h(5) }, { last_seen: null }, { last_seen: h(1) }] }), h(1));
  assert.equal(lastSeen({ users: [] }), null);
});

test('dashboard renders every app, newest first, plus unconnected', () => {
  const html = renderDashboard(DEMO(NOW), APPS, UNCONNECTED, NOW);
  for (const a of Object.values(APPS)) assert.ok(html.includes(a.name), a.name);
  for (const u of UNCONNECTED) assert.ok(html.includes(u.name), u.name);
  assert.ok(html.indexOf('AMR Jobs') < html.indexOf('Automater'), 'AMR (3 h) before Automater (53 h)');
  assert.ok(html.includes('3</b><span>ændringer 24 t'), 'summary sums changes_24h');
});

test('names are escaped', () => {
  const d = { apps: [{ key: 'amr', users: [{ name: '<b>x</b>', last_seen: h(1) }], stats: {}, last_activity: null }] };
  const html = renderDashboard(d, APPS, [], NOW);
  assert.ok(!html.includes('<b>x</b>') && html.includes('&lt;b&gt;x&lt;/b&gt;'));
});

test('zwei card shows who changed last, and a failed fetch shows a note', () => {
  const html = renderDashboard(DEMO(NOW), APPS, UNCONNECTED, NOW);
  assert.ok(html.includes('sidst ændret af Alex'));
  assert.ok(html.includes('41</b><span>drinks i alt'));
  assert.ok(!UNCONNECTED.some((u) => u.name.startsWith('Zwei')));
  const bad = renderDashboard({ apps: [{ key: 'zwei', users: [], stats: {}, error: true }] }, APPS, [], NOW);
  assert.ok(bad.includes('Kunne ikke hente data'));
});

test('unknown app keys are skipped', () => {
  const html = renderDashboard({ apps: [{ key: 'nope', users: [], stats: {} }] }, APPS, [], NOW);
  assert.ok(html.includes('0/0'));
});
