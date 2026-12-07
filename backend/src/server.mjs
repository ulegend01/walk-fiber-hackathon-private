import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';

import { DenyAllAttestationVerifier, RemoteAttestationVerifier } from './attestation.mjs';
import { openDatabase } from './database.mjs';
import { FiberClient } from './fiber-client.mjs';
import { createHttpServer } from './http-server.mjs';
import { WalkService } from './walk-service.mjs';

const port = Number(process.env.WALK_API_PORT ?? 8787);
const host = process.env.WALK_API_HOST ?? '127.0.0.1';
const database = openDatabase(process.env.WALK_DATABASE_PATH ?? resolve('backend', 'data', 'walk.sqlite'));
const fiber = new FiberClient({ rpcUrl: process.env.WALK_FIBER_RPC_URL ?? 'http://127.0.0.1:8237/' });
const attestation = process.env.WALK_ATTESTATION_VERIFY_URL
  ? new RemoteAttestationVerifier({
      verifyUrl: process.env.WALK_ATTESTATION_VERIFY_URL,
      apiKey: process.env.WALK_ATTESTATION_API_KEY,
      policy: process.env.WALK_ATTESTATION_POLICY ?? 'production-play',
    })
  : new DenyAllAttestationVerifier();
const service = new WalkService({ database, fiber, attestation });
const allowedOrigins = String(process.env.WALK_ALLOWED_ORIGINS ?? '').split(',').map(value => value.trim()).filter(Boolean);
const publicHtml = readFileSync(resolve('backend', 'public', 'index.html'), 'utf8');
const server = createHttpServer({ service, allowedOrigins, publicHtml, requireHttps: process.env.WALK_REQUIRE_HTTPS === 'true' });

server.listen(port, host, () => {
  console.log(`Walk API listening on http://${host}:${port}`);
  if (!process.env.WALK_ATTESTATION_VERIFY_URL) {
    console.warn('Shared activity sync is locked: WALK_ATTESTATION_VERIFY_URL is not configured.');
  }
});
