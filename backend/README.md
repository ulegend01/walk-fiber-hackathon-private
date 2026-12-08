# Walk secure backend

The backend is the authority for shared accounts, community membership, verified leaderboards, sponsored budgets and Fiber payouts. It uses Node's built-in HTTP, crypto and SQLite APIs, so no backend package installation is required on Node 22.

## Security model

- Passwords use salted scrypt hashes. Session tokens are random and only their SHA-256 hashes are stored.
- Fiber RPC is accepted only on loopback. Node passwords and keys never enter the mobile app or backend database.
- Public registration always creates a standard account and ignores any submitted role. A host-only, audited provisioning command can grant one testnet sponsor account; the database enforces a 1 CKB lifetime budget cap. There is no public role-assignment or admin payout route.
- Testnet reward operations require the Fiber node chain hash to match the official CKB testnet genesis hash. Sponsor invoices must be `Fibt` and exactly match the reserved sponsor budget. A challenge becomes active only after Fiber reports the invoice `Paid`.
- Reward claims are unique per challenge/user and payout invoice hash. Budget is reserved transactionally. The internal worker durably marks a send attempt before Fiber RPC; ambiguous outcomes are looked up and never automatically resent. A successful receipt is accepted only when its payment hash and preimage match.
- Shared activity accepts only `health-connect` labels with a single-use nonce and a successful remote device/app verifier response bound to the canonical payload. Device integrity is not step authenticity. With the current sideloaded APK and no verifier/token provider configured, activity ingestion and reward eligibility fail closed.

Copy `.env.example` values into the deployment environment; do not commit real credentials. Start with `npm run backend:start` and test with `npm run backend:test`.

New accounts are ordinary users. To provision the dedicated testnet demo sponsor, first register a separate real account in Walk, then run `npm run backend:grant-testnet-sponsor` from an interactive host terminal with `WALK_REWARD_NETWORK=testnet` and the existing persistent database path. The command asks only for the registered email and an exact confirmation phrase, records an audit event, and cannot create admins or additional sponsor grants. It does not request or display a password.

The live funding harness is `backend/test/live-sponsored-funding.mjs`. It refuses in-memory databases, checks both independent Fiber identities against the official testnet chain, snapshots channel identities before and after, and requires `WALK_LIVE_FIBER_CONFIRM=yes`. It funds exactly 1 testnet CKB. Run it only after the dedicated sponsor account is authorized and the sponsor has reviewed the challenge details. It does not fabricate activity; reward eligibility remains locked until a real verifier is configured.

Production deployment must terminate TLS in front of the API, configure `WALK_ATTESTATION_VERIFY_URL` and its secret through the host's secret manager, and expose the API—not the Fiber RPC—to clients.
