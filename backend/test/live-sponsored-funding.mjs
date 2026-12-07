import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

import { DenyAllAttestationVerifier } from '../src/attestation.mjs';
import { openDatabase } from '../src/database.mjs';
import { FiberClient } from '../src/fiber-client.mjs';
import { WalkService } from '../src/walk-service.mjs';

if (process.env.WALK_LIVE_FIBER_CONFIRM !== 'yes') {
  throw new Error('Set WALK_LIVE_FIBER_CONFIRM=yes to spend exactly 1 testnet CKB over the existing channel.');
}

const database = openDatabase(':memory:');
const receiver = new FiberClient({ rpcUrl: process.env.WALK_FIBER_RECEIVER_RPC ?? 'http://127.0.0.1:8237/' });
const payer = new FiberClient({ rpcUrl: process.env.WALK_FIBER_PAYER_RPC ?? 'http://127.0.0.1:8227/' });
const service = new WalkService({ database, fiber: receiver, attestation: new DenyAllAttestationVerifier() });

try {
  const registration = service.register({
    email: 'live-sponsor@walk.test',
    password: 'live-test-only-password',
    displayName: 'Walk Live Sponsor',
    handle: 'live_sponsor',
  });
  database.prepare("UPDATE users SET role='sponsor' WHERE id=?").run(registration.user.id);
  const sponsor = service.authenticate(registration.token);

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
