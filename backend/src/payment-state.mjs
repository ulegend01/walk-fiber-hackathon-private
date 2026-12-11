/**
 * One friendly vocabulary for every payment Walk makes or receives. This is DISPLAY only: it never changes how money is stored,
 * reserved or reconciled, and it never causes a payment to be sent again. A payment is shown as "uncertain" only when Walk has
 * genuinely been unable to establish the outcome for UNCERTAIN_AFTER_SECONDS; before that a slow Fiber payment is simply "confirming".
 */
export const UNCERTAIN_AFTER_SECONDS = 180;

const TEXT = {
  preparing: { label: 'Preparing payment', detail: 'Walk is checking the invoice and reserving the amount.' },
  sending: { label: 'Sending payment', detail: 'The payment is on its way over Fiber.' },
  confirming: { label: 'Confirming payment', detail: 'Fiber payments usually finish within seconds. The amount is held safely until it is confirmed.' },
  completed: { label: 'Payment completed', detail: 'Confirmed over Fiber. The payment hash is your receipt.' },
  failed: { label: 'Payment failed', detail: 'Nothing was taken from your balance.' },
  uncertain: { label: 'Taking longer than expected', detail: 'Walk could not confirm the outcome yet. It keeps checking Fiber directly, will never send this payment a second time, and the amount stays reserved until the result is known.' },
};

/** @param status the stored status (requested|queued|sending|paying|uncertain|paid|settled|credited|confirmed|failed|released|expired)  @param createdAt ISO time the payment was requested */
export function paymentPhase(status, createdAt, nowMs = Date.now()) {
  const age = createdAt ? Math.max(0, (nowMs - Date.parse(createdAt)) / 1000) : 0;
  let phase;
  if (['paid', 'settled', 'credited', 'confirmed'].includes(status)) phase = 'completed';
  else if (['failed', 'released', 'rejected'].includes(status)) phase = 'failed';
  else if (['requested', 'queued', 'pending'].includes(status)) phase = age < 15 ? 'preparing' : age < UNCERTAIN_AFTER_SECONDS ? 'confirming' : 'uncertain';
  else if (['sending', 'paying'].includes(status)) phase = age < 5 ? 'sending' : age < UNCERTAIN_AFTER_SECONDS ? 'confirming' : 'uncertain';
  else if (status === 'uncertain') phase = age < UNCERTAIN_AFTER_SECONDS ? 'confirming' : 'uncertain';
  else phase = 'confirming';
  return { phase, ...TEXT[phase], final: phase === 'completed' || phase === 'failed' };
}
