export class RemoteAttestationVerifier {
  constructor({ verifyUrl, apiKey, policy = 'production-play', packageName = 'com.walklab.healthconnect', fetchImpl = fetch }) {
    this.verifyUrl = verifyUrl;
    this.apiKey = apiKey;
    this.packageName = packageName;
    this.policy = policy;
    this.fetch = fetchImpl;
  }

  async verify({ token, nonce, payloadHash }) {
    if (!this.verifyUrl || !this.apiKey) {
      throw new Error('Production activity attestation is not configured.');
    }
    const response = await this.fetch(this.verifyUrl, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${this.apiKey}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ token, nonce, payloadHash, packageName: this.packageName, policy: this.policy }),
    });
    if (!response.ok) throw new Error('Activity attestation verification failed.');
    const result = await response.json();
    if (result.valid !== true || result.packageName !== this.packageName || result.payloadHash !== payloadHash || result.policy !== this.policy || !result.attestationId) {
      throw new Error('Device attestation was rejected.');
    }
    return { attestationId: String(result.attestationId), policy: this.policy };
  }
}

export class DenyAllAttestationVerifier {
  async verify() {
    throw new Error('Production activity attestation is not configured.');
  }
}
