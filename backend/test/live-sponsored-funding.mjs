import assert from 'node:assert/strict';
import { isAbsolute } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import { DenyAllAttestationVerifier } from '../src/attestation.mjs';
import { openDatabase } from '../src/database.mjs';
import { FiberClient } from '../src/fiber-client.mjs';
import { verifyFiberTestnetNetwork } from '../src/network-guard.mjs';
import { WalkService } from '../src/walk-service.mjs';

if (process.env.WALK_LIVE_FIBER_CONFIRM !== 'yes') {
  throw new Error('Set WALK_LIVE_FIBER_CONFIRM=yes only after the selected sponsor and challenge are reviewed; this pays exactly 1 testnet CKB over the existing channel.');
}

const databasePath = process.env.WALK_DATABASE_PATH;
const sponsorId = process.env.WALK_LIVE_SPONSOR_ID;
if (!databasePath || databasePath === ':memory:' || !isAbsolute(databasePath)) {
  throw new Error('Set WALK_DATABASE_PATH to the absolute persistent Walk database path. In-memory databases are rejected for live funding.');
}
if (!sponsorId) throw new Error('Set WALK_LIVE_SPONSOR_ID to an existing sponsor account in the persistent Walk database.');

const database = openDatabase(databasePath);
const receiver = new FiberClient({ rpcUrl: process.env.WALK_FIBER_RECEIVER_RPC ?? 'http://127.0.0.1:8237/' });
const payer = new FiberClient({ rpcUrl: process.env.WALK_FIBER_PAYER_RPC ?? 'http://127.0.0.1:8227/' });
const networkVerifier = async () => {
  await verifyFiberTestnetNetwork(receiver, { rpcUrl: process.env.WALK_CKB_TESTNET_RPC_URL ?? 'https://testnet.ckb.dev/' });
  const payerInfo = await payer.nodeInfo();
  if (String(payerInfo.chain_hash ?? '').toLowerCase() !== '0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606') {
    throw new Error('The Fiber payer is not connected to CKB testnet.');
  }
};
const service = new WalkService({ database, fiber: receiver, attestation: new DenyAllAttestationVerifier(), rewardNetwork: 'testnet', networkVerifier });

try {
  const ckbRpcUrl = new URL(process.env.WALK_CKB_TESTNET_RPC_URL ?? 'https://testnet.ckb.dev/');
  if (ckbRpcUrl.protocol !== 'https:' || ckbRpcUrl.hostname !== 'testnet.ckb.dev') {
    throw new Error('Live testnet funding is restricted to the official HTTPS CKB testnet RPC. No invoice or payment was attempted.');
  }
  const ckbResponse = await fetch(ckbRpcUrl, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'get_block_hash', params: ['0x0'] }),
  });
  if (!ckbResponse.ok) throw new Error('Official CKB testnet RPC was unavailable. No invoice or payment was attempted.');
  const ckbPayload = await ckbResponse.json();
  if (ckbPayload.error || !/^0x[0-9a-f]{64}$/i.test(String(ckbPayload.result))) {
    throw new Error('Official CKB testnet genesis hash could not be verified. No invoice or payment was attempted.');
  }
  const testnetGenesisHash = ckbPayload.result.toLowerCase();
  const [payerNodeBefore, receiverNodeBefore, payerChannelsBefore, receiverChannelsBefore] = await Promise.all([
    payer.nodeInfo(), receiver.nodeInfo(), payer.listChannels(), receiver.listChannels(),
  ]);
  if (payerNodeBefore.chain_hash.toLowerCase() !== testnetGenesisHash
    || receiverNodeBefore.chain_hash.toLowerCase() !== testnetGenesisHash) {
    throw new Error('One or both Fiber nodes do not match the official CKB testnet genesis hash. No invoice or payment was attempted.');
  }
  if (payerNodeBefore.pubkey === receiverNodeBefore.pubkey) throw new Error('Payer and receiver identities are not independent. No payment was attempted.');
  if (!payerChannelsBefore.length || !receiverChannelsBefore.length) throw new Error('Both existing Fiber nodes must already have channels. No channel was opened and no payment was attempted.');
  const channelSnapshot = channels => channels.map(channel => `${channel.channel_id}:${channel.state?.state_name ?? ''}`).sort();
  const payerChannelSnapshot = channelSnapshot(payerChannelsBefore);
  const receiverChannelSnapshot = channelSnapshot(receiverChannelsBefore);

  const sponsorRecord = database.prepare(`SELECT u.* FROM users u JOIN sponsor_grants g ON g.user_id=u.id
    WHERE u.id=? AND u.role='sponsor' AND g.network='testnet' AND g.budget_cap_shannons='100000000'`).get(sponsorId);
  if (!sponsorRecord) throw new Error('The selected persistent Walk account does not have sponsor permissions. No invoice or payment was attempted.');
  const sponsor = service.publicUser(sponsorRecord);
  const startsOn = new Date().toISOString().slice(0, 10);
  const ends = new Date(`${startsOn}T00:00:00.000Z`);
  ends.setUTCDate(ends.getUTCDate() + 14);
  const endsOn = ends.toISOString().slice(0, 10);

  const challenge = await service.createSponsoredChallenge(sponsor, {
    title: 'Walk Together: 10K Steps',
    description: 'A testnet-funded community challenge. Reward eligibility stays locked until real activity verification is configured.',
    targetSteps: 10000,
    startsOn,
    endsOn,
    rewardPerUser: '100000000',
    budgetShannons: '100000000',
  });
  assert.equal(challenge.funding_status, 'pending');
  assert.equal(challenge.status, 'draft');

  const payment = await payer.sendPayment(challenge.funding_invoice);
  assert.equal(payment.payment_hash, challenge.funding_payment_hash);

  let payerState;
  let invoiceState;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    [payerState, invoiceState] = await Promise.all([
      payer.getPayment(challenge.funding_payment_hash),
      receiver.getInvoice(challenge.funding_payment_hash),
    ]);
    if (payerState.status === 'Success' && invoiceState.status === 'Paid') break;
    await delay(1_000);
  }
  assert.equal(payerState.status, 'Success');
  assert.equal(invoiceState.status, 'Paid');

  const [payerNodeAfter, receiverNodeAfter, payerChannelsAfter, receiverChannelsAfter] = await Promise.all([
    payer.nodeInfo(), receiver.nodeInfo(), payer.listChannels(), receiver.listChannels(),
  ]);
  assert.deepEqual(channelSnapshot(payerChannelsAfter), payerChannelSnapshot);
  assert.deepEqual(channelSnapshot(receiverChannelsAfter), receiverChannelSnapshot);
  assert.equal(payerNodeAfter.pubkey, payerNodeBefore.pubkey);
  assert.equal(receiverNodeAfter.pubkey, receiverNodeBefore.pubkey);

  const activated = await service.verifyChallengeFunding(sponsor, challenge.id);
  assert.equal(activated.funding_status, 'confirmed');
  assert.equal(activated.status, 'active');

  console.log(JSON.stringify({
    challengeId: challenge.id,
    paymentHash: challenge.funding_payment_hash,
    amountShannons: challenge.budget_shannons,
    payerStatus: payerState.status,
    invoiceStatus: invoiceState.status,
    ckbTestnetGenesisHash: testnetGenesisHash,
    payerAndReceiverIdentitiesDistinct: payerNodeBefore.pubkey !== receiverNodeBefore.pubkey,
    channelSnapshotsUnchanged: true,
    challengeStatus: activated.status,
    fundingStatus: activated.funding_status,
  }));
} finally {
  database.close();
}
