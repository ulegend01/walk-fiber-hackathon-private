export const CKB_TESTNET_GENESIS_HASH = '0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606';

export async function verifyFiberTestnetNetwork(fiber, {
  rpcUrl = 'https://testnet.ckb.dev/',
  fetchImpl = fetch,
} = {}) {
  const url = new URL(rpcUrl);
  if (url.protocol !== 'https:' || url.hostname !== 'testnet.ckb.dev'
    || url.username || url.password || url.search || url.hash) {
    throw new Error('The official CKB testnet RPC is required for reward operations.');
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  let response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'get_block_hash', params: ['0x0'] }),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }
  if (!response.ok) throw new Error('The official CKB testnet RPC is unavailable.');
  const payload = await response.json();
  const officialHash = String(payload.result ?? '').toLowerCase();
  if (payload.error || officialHash !== CKB_TESTNET_GENESIS_HASH) {
    throw new Error('The CKB testnet genesis hash could not be verified.');
  }
  const nodeInfo = await fiber.nodeInfo();
  if (String(nodeInfo.chain_hash ?? '').toLowerCase() !== officialHash) {
    throw new Error('The configured Fiber node is not connected to CKB testnet.');
  }
  return { chainHash: officialHash };
}
