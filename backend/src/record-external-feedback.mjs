// Records feedback that testers reported outside the app (messages), with NO reporter account: the reporter is unknown and is never invented.
// Usage: node backend/src/record-external-feedback.mjs [--resolve <id> "note"]   (default: record the 1.4.8 items as New; safe to repeat)
import { DatabaseSync } from 'node:sqlite';
import { resolve } from 'node:path';
import { openDatabase } from './database.mjs';

const ITEMS = [
  { id: 'fdb_ext_148_signin', category: 'bug', kind: 'bug', title: 'Redundant sign-in after registration',
    message: 'Redundant sign-in after registration: testers created an account successfully but were asked to sign in again from the Profile section. Reported by testers of 1.4.8 outside the app (message); reporter identities not recorded.' },
  { id: 'fdb_ext_148_goal', category: 'idea', kind: 'suggestion', title: 'Missing personalized step goal during onboarding',
    message: 'Missing personalized step goal during onboarding: testers expected to choose a daily step target (3,000 / 5,000 / 8,000 / 10,000 / custom) right after creating an account. Reported by testers of 1.4.8 outside the app; reporter identities not recorded.' },
  { id: 'fdb_ext_148_text', category: 'confusing', kind: 'usability', title: 'Excessive text throughout the application',
    message: 'Excessive text throughout the application: testers found Walk too wordy; wanted shorter headings, less explanation and clearer hierarchy. Reported by testers of 1.4.8 outside the app; reporter identities not recorded.' },
];
const dbPath = resolve(process.env.WALK_DB_PATH ?? 'backend/data/walk.sqlite');
const db = openDatabase(dbPath);
const args = process.argv.slice(2);
if (args[0] === '--resolve') {
  const item = ITEMS.find(entry => entry.id === args[1]); if (!item) throw new Error('Unknown feedback id.');
  db.prepare("INSERT INTO feedback_triage (feedback_id,kind,state,note,updated_by,updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT(feedback_id) DO UPDATE SET state=excluded.state,note=excluded.note,updated_at=excluded.updated_at")
    .run(item.id, item.kind, 'resolved', String(args[2] ?? '').slice(0, 300), 'system', new Date().toISOString());
  console.log('resolved', item.id);
} else {
  for (const item of ITEMS) {
    const exists = db.prepare('SELECT 1 FROM feedback WHERE id=?').get(item.id);
    if (!exists) db.prepare("INSERT INTO feedback (id,user_id,category,message,app_version,screen,created_at,source) VALUES (?,NULL,?,?,?,?,?,'external-report')").run(item.id, item.category, item.message, '1.4.8', null, new Date().toISOString());
    console.log(exists ? 'already recorded' : 'recorded', item.id, '-', item.title);
  }
}
