import assert from 'node:assert/strict';
import test from 'node:test';

import { CKB_TESTNET_GENESIS_HASH, verifyFiberTestnetNetwork } from '../src/network-guard.mjs';

test('testnet reward guard compares official CKB genesis to the configured Fiber node', async () => {
  let fiberCalls = 0;
  const fiber = { async nodeInfo() { fiberCalls += 1; return { chain_hash: CKB_TESTNET_GENESIS_HASH }; } };
  const fetchImpl = async () => ({ ok: true, async json() { return { result: CKB_TESTNET_GENESIS_HASH }; } });
  const result = await verifyFiberTestnetNetwork(fiber, { fetchImpl });
  assert.equal(result.chainHash, CKB_TESTNET_GENESIS_HASH);
  assert.equal(fiberCalls, 1);
});

test('testnet reward guard rejects a wrong RPC host or a mismatched Fiber chain', async () => {
  let fiberCalls = 0;
  const fiber = { async nodeInfo() { fiberCalls += 1; return { chain_hash: `0x${'f'.repeat(64)}` }; } };
  await assert.rejects(() => verifyFiberTestnetNetwork(fiber, { rpcUrl: 'https://example.com/', fetchImpl: async () => { throw new Error('must not call'); } }), /official CKB testnet RPC/);
  await assert.rejects(() => verifyFiberTestnetNetwork(fiber, { fetchImpl: async () => ({ ok: true, async json() { return { result: CKB_TESTNET_GENESIS_HASH }; } }) }), /Fiber node is not connected/);
  assert.equal(fiberCalls, 1);
});
