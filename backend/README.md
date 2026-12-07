# Walk secure backend

The backend is the authority for shared accounts, community membership, verified leaderboards, sponsored budgets and Fiber payouts. It uses Node's built-in HTTP, crypto and SQLite APIs, so no backend package installation is required on Node 22.

## Security model

- Passwords use salted scrypt hashes. Session tokens are random and only their SHA-256 hashes are stored.
- Fiber RPC is accepted only on loopback. Node passwords and keys never enter the mobile app or backend database.
- Sponsor budgets become active only after the backend observes the exact Fiber funding invoice in `Paid` state.
- Reward claims are unique per challenge/user and payout invoice hash. Budget is reserved atomically before payout.
- Only an administrator worker can process queued payouts. Retrying a paid claim cannot send it again.
- Shared activity accepts only `health-connect` records with a single-use nonce and successful external device-attestation verification. With no verifier configured, ingestion fails closed.

Copy `.env.example` values into the deployment environment; do not commit real credentials. Start with `npm run backend:start` and test with `npm run backend:test`.

New accounts are ordinary users. Grant sponsor or administrator authority only from the backend host with `npm run backend:user-role -- [EMAIL REDACTED] sponsor` (or `admin`). This keeps public registration from self-assigning payout authority.

Production deployment must terminate TLS in front of the API, configure `WALK_ATTESTATION_VERIFY_URL` and its secret through the host's secret manager, and expose the API—not the Fiber RPC—to clients.
