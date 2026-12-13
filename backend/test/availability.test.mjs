import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { classify, openMonitorDb, record } from '../monitor/availability-monitor.mjs';

const ok = { internet: true, tailscale: true, apiLocal: true, publicOk: true, fiberWalk: true, fiberFaucet: true };
const at = minute => new Date(Date.UTC(2026, 11, 13, 0, minute));

test('AVAILABILITY: failures are attributed to the most fundamental cause', () => {
  assert.equal(classify(ok), null);
  assert.equal(classify({ ...ok, internet: false, tailscale: false, apiLocal: false }), 'internet_disconnected');
  assert.equal(classify({ ...ok, tailscale: false, apiLocal: false }), 'tailscale_failure');
  assert.equal(classify({ ...ok, apiLocal: false, publicOk: false }), 'api_failure');
  assert.equal(classify({ ...ok, publicOk: false }), 'public_path_failure');
  assert.equal(classify({ ...ok, fiberWalk: false }), 'fiber_node_failure');
});

test('AVAILABILITY: an outage needs two failing cycles, is closed on recovery, and Fiber trouble is only "degraded"', () => {
  const db = openMonitorDb(':memory:');
  record(db, ok, at(0));
  record(db, { ...ok, apiLocal: false, publicOk: false }, at(1));
  assert.equal(db.prepare('SELECT COUNT(*) c FROM episodes').get().c, 0, 'one slow probe is not an outage');
  record(db, { ...ok, apiLocal: false, publicOk: false }, at(2));
  let episode = db.prepare('SELECT * FROM episodes').get();
  assert.deepEqual([episode.kind, episode.cause, episode.ended_at], ['outage', 'api_failure', null]);
  record(db, ok, at(3));
  episode = db.prepare('SELECT * FROM episodes WHERE kind=?').get('outage');
  assert.equal(episode.ended_at, at(3).toISOString());
  record(db, { ...ok, fiberFaucet: false }, at(4)); record(db, { ...ok, fiberFaucet: false }, at(5));
  assert.equal(db.prepare("SELECT kind FROM episodes WHERE cause='fiber_node_failure'").get().kind, 'degraded');
});
