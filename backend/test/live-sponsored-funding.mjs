import assert from 'node:assert/strict';
import { isAbsolute } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import { DenyAllAttestationVerifier } from '../src/attestation.mjs';
import { openDatabase } from '../src/database.mjs';
import { FiberClient } from '../src/fiber-client.mjs';
import { WalkService } from '../src/walk-service.mjs';

if (process.env.WALK_LIVE_FIBER_CONFIRM !== 'yes') {
  throw new Error('Set WALK_LIVE_FIBER_CONFIRM=yes to spend exactly 1 testnet CKB over the existing channel.');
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
const service = new WalkService({ database, fiber: receiver, attestation: new DenyAllAttestationVerifier() });

try {
  const sponsorRecord = database.prepare("SELECT * FROM users WHERE id=? AND role IN ('sponsor','admin')").get(sponsorId);
  if (!sponsorRecord) throw new Error('The selected persistent Walk account does not have sponsor permissions. No invoice or payment was attempted.');
  const sponsor = service.publicUser(sponsorRecord);

  const challenge = await service.createSponsoredChallenge(sponsor, {
    title: 'Live Fiber funding verification',
    description: 'One controlled testnet CKB verifies the Walk sponsor-funding path.',
    targetSteps: 1,
    startsOn: '2026-12-07',
    endsOn: '2026-12-31',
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

  const activated = await service.verifyChallengeFunding(sponsor, challenge.id);
  assert.equal(activated.funding_status, 'confirmed');
  assert.equal(activated.status, 'active');

  console.log(JSON.stringify({
    challengeId: challenge.id,
    paymentHash: challenge.funding_payment_hash,
    amountShannons: challenge.budget_shannons,
    payerStatus: payerState.status,
    invoiceStatus: invoiceState.status,
    challengeStatus: activated.status,
    fundingStatus: activated.funding_status,
  }));
} finally {
  database.close();
}
