import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderServer, span } from '../js/server.js';
import { DEMO_SERVER } from '../js/demo.js';

const NOW = Date.parse('2026-12-26T12:00:00Z');
const make = (data = {}, ageS = 20) => {
  const s = DEMO_SERVER(NOW);
  return { ...s, reported_at: new Date(NOW - ageS * 1000).toISOString(), data: { ...s.data, ...data } };
};

test('online shows players, lag and backup', () => {
  const h = renderServer(make());
  for (const x of ['Online', '2/20', 'Christian, Hammerfall', '20,0', '24,6 ms', 'Kører', 'OK', '1 %', 'tændt i 2 t 14 min', 'Seneste backup']) assert.ok(h.includes(x), x);
  assert.ok(!h.includes('alert'));
});

test('three missed reports mean no contact, never online', () => {
  assert.ok(renderServer(make({}, 170)).includes('Online'));
  const h = renderServer(make({ visits: [] }, 200));
  assert.ok(h.includes('Ingen kontakt siden') && !h.includes('Online') && !h.includes('Hammerfall'));
});

test('other states show no players or lag', () => {
  for (const [state, text] of [['starting', 'Starter'], ['stopped', 'Stoppet'], ['hung', 'Svarer ikke'], ['crashed', 'Gået ned'], ['stopping', 'Lukker ned']]) {
    const h = renderServer(make({ state, tick: null, visits: [] }));
    assert.ok(h.includes(text), state);
    assert.ok(!h.includes('TPS') && !h.includes('spillere'), state);
  }
});

test('problems are marked', () => {
  const count = (d) => (renderServer(make(d)).match(/alert/g) || []).length;
  const slow = (n) => ({ tick: { tps: 13.2, ms: 75.7, p95: 268.9, at: NOW / 1000, slow: n } });
  assert.equal(count(slow(1)), 0);
  assert.ok(renderServer(make(slow(1))).includes('kort hak'));
  assert.equal(count(slow(2)), 2);
  assert.ok(!renderServer(make(slow(2))).includes('kort hak'));
  assert.equal(count({ playit: 'unknown' }), 1);
  assert.equal(count({ backup: { state: 'failed', at: null } }), 1);
  assert.equal(count({ backup: { state: 'missing', at: 1798270776, bytes: 1 } }), 1);
});

test('no data and failed fetch', () => {
  assert.ok(renderServer(null).includes('ikke sendt noget'));
  assert.ok(renderServer({ error: true }).includes('Kunne ikke hente'));
});

test('player names are escaped, hidden players counted', () => {
  const h = renderServer(make({ players: { online: 3, max: 20, names: ['<img>'] } }));
  assert.ok(h.includes('&lt;img&gt; og 2 uden navn') && !h.includes('<img>'));
});

test('span', () => {
  assert.equal(span(59), '0 min');
  assert.equal(span(3700), '1 t 1 min');
  assert.equal(span(90000), '1 d 1 t');
});

test('visit log', () => {
  const at = NOW / 1000;
  const visits = [{ n: '<b>', in: at - 600, out: null }, { n: 'Dratsy', in: at - 9000, out: at - 8000 }];
  const h = renderServer(make({ visits }));
  assert.ok(h.includes('Seneste spillere') && h.includes('inde nu') && h.includes('Dratsy') && h.includes('&lt;b&gt;') && !h.includes('<b>&'));
  assert.ok(!renderServer(make({ visits }, 200)).includes('inde nu')); // no contact: nobody is claimed to be on
  assert.ok(!renderServer(make({ visits: [] })).includes('Seneste spillere'));
  assert.ok(!renderServer(make({ visits: undefined })).includes('Seneste spillere'));
});
