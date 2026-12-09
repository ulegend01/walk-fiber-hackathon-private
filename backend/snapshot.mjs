// Consistent online snapshot of the live database: node backend/snapshot.mjs <target.sqlite>
import { DatabaseSync } from 'node:sqlite';
import { existsSync } from 'node:fs';
const target = process.argv[2];
if (!target || existsSync(target)) { console.error('Give a target path that does not exist yet.'); process.exit(2); }
const db = new DatabaseSync(new URL('./data/walk.sqlite', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
db.exec(`VACUUM INTO '${target.replaceAll("'", "''")}'`);
db.close();
console.log('snapshot written');
