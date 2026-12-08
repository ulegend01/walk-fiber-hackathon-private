import assert from 'node:assert/strict';
import test from 'node:test';

import { DenyAllAttestationVerifier, RemoteAttestationVerifier } from '../src/attestation.mjs';

const payloadHash = 'a'.repeat(64);
const nonce = 'n'.repeat(32);
const token = 'test-attestation-token-with-enough-length';

test('activity verifier requires HTTPS, a supported policy, and a key', () => {
  assert.throws(() => new RemoteAttestationVerifier({ verifyUrl: 'http://verify.example', apiKey: 'a'.repeat(32) }), /HTTPS/);
  assert.throws(() => new RemoteAttestationVerifier({ verifyUrl: 'https://verify.example', apiKey: 'short' }), /API key/);
  assert.throws(() => new RemoteAttestationVerifier({ verifyUrl: 'https://verify.example', apiKey: 'a'.repeat(32), policy: 'testnet-bypass' }), /policy/);
});

test('activity verifier rejects a response not bound to the exact app and payload', async () => {
  const verifier = new RemoteAttestationVerifier({
    verifyUrl: 'https://verify.example/attest', apiKey: 'a'.repeat(32),
    fetchImpl: async () => ({ ok: true, async json() { return { valid: true, packageName: 'other.app', payloadHash, policy: 'production-play', attestationId: 'att_1' }; } }),
  });
  await assert.rejects(() => verifier.verify({ token, nonce, payloadHash }), error => error.status === 403);
});

test('unconfigured activity verification fails closed with a retryable service status', async () => {
  await assert.rejects(() => new DenyAllAttestationVerifier().verify({}), error => error.status === 503);
});
