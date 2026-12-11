(() => {
  const $ = id => document.getElementById(id); const CKB = 100000000n;
  const fmt = v => { const n = BigInt(v); const w = n / CKB, f = (n % CKB).toString().padStart(8, '0').replace(/0+$/, ''); return `${w}${f ? '.' + f : ''} CKB`; };
  const api = async (path, body) => { const r = await fetch(path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Something went wrong. Please try again.'); return j; };
  let timer = null, current = '', busy = false, ticket = '';
  const show = (el, on) => { el.hidden = !on; };
  let requiresWalk = false;
  async function info() { try { const i = await api('/faucet/api/info'); requiresWalk = Boolean(i.requiresWalk); $('state').textContent = i.open ? `Open. Up to ${fmt(i.perRequestMaxShannons)} per request. Faucet left: ${fmt(i.remainingBudgetShannons)}.` : (i.paused ? 'The faucet is paused right now. Please come back later.' : 'The faucet is not open yet.'); } catch (e) { $('state').textContent = e.message; } }
  async function decode() {
    const invoice = $('invoice').value.trim(); current = invoice; $('go').disabled = true; show($('result'), false);
    if (!invoice) { show($('details'), false); return; }
    try {
      const d = await api('/faucet/api/decode', { invoice, ticket }); if (invoice !== current) return;
      show($('details'), true); $('d-amount').textContent = fmt(d.amountShannons); $('d-asset').textContent = d.asset; $('d-network').textContent = d.network;
      $('d-expiry').textContent = d.expiresAt ? new Date(d.expiresAt).toLocaleString() : 'not stated'; $('d-allow').textContent = d.allowance ? (d.allowance.dailyRemainingShannons != null ? `${fmt(d.allowance.dailyRemainingShannons)} left today` : 'No limit') + (d.allowance.unlimited ? '' : ` · ${fmt(d.allowance.remainingShannons)} of ${fmt(d.allowance.totalShannons)} overall`) : '—';
      const ul = $('problems'); ul.textContent = ''; for (const p of d.problems) { const li = document.createElement('li'); li.textContent = p; ul.appendChild(li); }
      $('go').disabled = !d.canRequest; if (d.existingRequest) await poll(d.paymentHash);
    } catch (e) { show($('details'), true); ['d-amount', 'd-asset', 'd-network', 'd-expiry', 'd-allow'].forEach(i => { $(i).textContent = '—'; }); const ul = $('problems'); ul.textContent = ''; const li = document.createElement('li'); li.textContent = e.message; ul.appendChild(li); }
  }
  const later = () => { clearTimeout(timer); timer = setTimeout(decode, 350); };
  function render(r) { const box = $('result'); show(box, true); box.className = 'card ' + (r.status === 'settled' ? 'ok' : r.status === 'failed' ? 'err' : ''); box.textContent = ''; const h = document.createElement('b'); h.textContent = { settled: 'Sent', failed: 'Not sent', uncertain: 'Confirming…', sending: 'Sending…' }[r.status] || r.status; const p = document.createElement('p'); p.textContent = r.message || ''; box.append(h, p);
    if (r.paymentHash) { const dl = document.createElement('p'); dl.className = 'note'; dl.textContent = `Receipt: ${fmt(r.amountShannons)} · payment ${r.paymentHash.slice(0, 12)}…${r.paymentHash.slice(-6)} · ${r.settledAt ? new Date(r.settledAt).toLocaleString() : new Date(r.createdAt).toLocaleString()}`; box.append(dl); } }
  async function poll(hash) { for (let i = 0; i < 20; i += 1) { const r = await api('/faucet/api/status', { paymentHash: hash }); if (r.status === 'none') return; render(r); if (r.status === 'settled' || r.status === 'failed') return; await new Promise(res => setTimeout(res, 3000)); } }
  $('go').addEventListener('click', async () => {
    if (busy) return; busy = true; $('go').disabled = true; $('go').textContent = 'Sending…';
    try { const r = await api('/faucet/api/request', { invoice: $('invoice').value.trim(), ticket }); render(r); if (r.status === 'uncertain' || r.status === 'sending') await poll(r.paymentHash); }
    catch (e) { render({ status: 'failed', message: e.message }); } finally { busy = false; $('go').textContent = 'Request testnet CKB'; info(); decode(); }
  });
  $('invoice').addEventListener('input', later);
  $('paste').addEventListener('click', async () => { try { $('invoice').value = (await navigator.clipboard.readText()).trim(); decode(); } catch { $('invoice').focus(); $('state').textContent = 'Your browser blocked paste. Long-press the box and paste manually.'; } });
  $('clear').addEventListener('click', () => { $('invoice').value = ''; decode(); });
  // Walk can pass the invoice in the URL fragment (#invoice=...). Fragments are never sent to any server; we remove it from the address bar right away.
  const fragParams = new URLSearchParams(location.hash.slice(1)); const frag = fragParams.get('invoice'); ticket = fragParams.get('ticket') || '';
  if (frag) { $('invoice').value = frag; history.replaceState(null, '', location.pathname); decode(); }
  info().then(() => {
    // With ownership protection on, a visitor without a ticket cannot be paid: say so first, before asking them to paste anything.
    if (requiresWalk && !ticket) { show($('needwalk'), true); show($('invoicecard'), false); }
  });
})();
