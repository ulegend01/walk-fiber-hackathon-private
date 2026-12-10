// Isolated campaign test environment: a SEPARATE database, a mock Fiber, synthetic accounts. Never touches the live API or its data.
// Usage: node --no-warnings backend/test-env/serve-fixtures.mjs [port]   (default 8788, loopback only)
import { rmSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { openDatabase } from '../src/database.mjs';
import { WalkService } from '../src/walk-service.mjs';
import { createHttpServer } from '../src/http-server.mjs';
import { DenyAllAttestationVerifier } from '../src/attestation.mjs';
import { MockFiber } from './mock-fiber.mjs';
import { seedFixtures, FIXTURE_PASSWORD } from './fixtures.mjs';

const port = Number(process.argv[2] ?? 8788);
const dir = resolve('backend', 'test-env', 'data'); mkdirSync(dir, { recursive: true });
const file = resolve(dir, 'fixtures.sqlite');
for (const suffix of ['', '-wal', '-shm']) rmSync(file + suffix, { force: true }); // always a fresh synthetic database
const database = openDatabase(file);
const fiber = new MockFiber();
const clock = { value: null };
const service = new WalkService({ walletEnabled: true, database, fiber, attestation: new DenyAllAttestationVerifier(), rewardNetwork: 'testnet', networkVerifier: async () => true, now: () => clock.value ?? new Date() });
const seeded = await seedFixtures({ service, database, clock, fiber });
clock.value = null;
// Fixture-only: every campaign in THIS database may use the human-review evidence path (the live policy allow-list is untouched and unrelated).
const all = { has: () => true };
service.demoPolicy = { mode: 'human-review-v1', challengeIds: all, participantIds: all, reviewerIds: all, adminReviewerIds: new Set() };
const server = createHttpServer({ service, allowedOrigins: [], publicHtml: '<h1>Walk FIXTURE environment</h1><p>Synthetic data only.</p>', publicScript: '', androidApkPath: '', requireHttps: false });
server.listen(port, '127.0.0.1', () => {
  console.log(`FIXTURE environment on http://127.0.0.1:${port} (mock Fiber, synthetic data, separate database)`);
  console.log(`Accounts (password ${FIXTURE_PASSWORD}):`, seeded.accounts.map(a => a.email).join(', '));
  console.log('Campaigns:'); for (const c of seeded.campaigns) console.log(` - ${c.title} [${c.fixture}] ${c.id}`);
});
