export class RemoteAttestationVerifier {
  constructor({ verifyUrl, apiKey, policy = 'production-play', packageName = 'com.walklab.healthconnect', fetchImpl = fetch }) {
    const parsedUrl = new URL(verifyUrl);
    if (parsedUrl.protocol !== 'https:' || parsedUrl.username || parsedUrl.password || parsedUrl.hash) {
      throw new Error('The activity verifier must use a public HTTPS endpoint without embedded credentials.');
    }
    if (!['production-play', 'demo-key-attestation'].includes(policy)) throw new Error('Unknown activity attestation policy.');
    if (typeof apiKey !== 'string' || apiKey.length < 24 || apiKey.length > 512) throw new Error('The activity verifier API key is invalid.');
    this.verifyUrl = parsedUrl.toString();
    this.apiKey = apiKey;
    this.packageName = packageName;
    this.policy = policy;
    this.fetch = fetchImpl;
  }

  async verify({ token, nonce, payloadHash }) {
    if (typeof token !== 'string' || token.length < 16 || token.length > 16_384
      || typeof nonce !== 'string' || nonce.length < 24 || nonce.length > 256
      || !/^([0-9a-f]{64})$/i.test(String(payloadHash))) {
      const error = new Error('Activity attestation evidence is malformed.');
      error.status = 403;
      throw error;
    }
    let response;
    let result;
    try {
      response = await this.fetch(this.verifyUrl, {
        method: 'POST',
        redirect: 'error',
        headers: {
          authorization: `Bearer ${this.apiKey}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ token, nonce, payloadHash, packageName: this.packageName, policy: this.policy }),
      });
      if (response.ok) result = await response.json();
    } catch {
      const error = new Error('Activity verification service is unavailable.');
      error.status = 503;
      throw error;
    }
    if (!response.ok) {
      const error = new Error('Activity verification service is unavailable.');
      error.status = 503;
      throw error;
    }
    if (!result || result.valid !== true || result.packageName !== this.packageName || result.payloadHash !== payloadHash
      || result.policy !== this.policy || typeof result.attestationId !== 'string'
      || result.attestationId.length < 1 || result.attestationId.length > 128) {
      const error = new Error('Device attestation was rejected.');
      error.status = 403;
      throw error;
    }
    return { attestationId: String(result.attestationId), policy: this.policy };
  }
}

export class DenyAllAttestationVerifier {
  async verify() {
    const error = new Error('Shared activity verification is not configured.');
    error.status = 503;
    throw error;
  }
}
