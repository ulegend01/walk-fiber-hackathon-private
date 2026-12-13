// Read-only availability report: node backend/monitor/availability-report.mjs [hours=24]
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
const hours = Number(process.argv[2] ?? 24);
const db = new DatabaseSync(resolve('backend', 'runtime', 'availability.sqlite'), { readOnly: true });
const since = new Date(Date.now() - hours * 3600_000).toISOString();
const samples = db.prepare('SELECT * FROM samples WHERE ts>=? ORDER BY ts').all(since);
const up = samples.filter(s => s.api_local && s.public_ok && s.internet).length;
const episodes = db.prepare('SELECT * FROM episodes WHERE COALESCE(ended_at, ?)>=? ORDER BY started_at').all(new Date().toISOString(), since);
const minutes = e => Math.round((Date.parse(e.ended_at ?? new Date().toISOString()) - Date.parse(e.started_at)) / 60000);
const byCause = {};
for (const e of episodes) if (e.kind !== 'degraded') byCause[`${e.kind}:${e.cause}`] = (byCause[`${e.kind}:${e.cause}`] ?? 0) + minutes(e);
console.log(`Window: last ${hours} h; ${samples.length} samples; public service up in ${samples.length ? (100 * up / samples.length).toFixed(1) : '?'}% of observed samples.`);
console.log('Downtime minutes by cause (gaps = laptop not reporting):'); console.table(byCause);
console.log('Episodes:'); console.table(episodes.map(e => ({ kind: e.kind, cause: e.cause, from: e.started_at, to: e.ended_at ?? 'ongoing', min: minutes(e) })));
