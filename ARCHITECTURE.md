# Walk architecture

Walk is a consumer fitness and community app whose sponsored challenges can pay small rewards over the CKB Fiber Network. This document describes what exists today (version 1.3.0), including the trust boundaries. Everything reward-related runs on **CKB testnet**.

## System diagram

```mermaid
flowchart LR
  subgraph Phone["Android phone (Walk app, Expo / React Native)"]
    HC["Health Connect\n(read-only steps)"]
    APP["Walk app\nlocal profile, goals, free challenges"]
    SS["SecureStore\n(session token only)"]
    HC --> APP
    APP --- SS
  end

  subgraph Browser["Any web browser"]
    WEB["Walk web preview\n(static HTML + script)"]
  end

  subgraph Host["Windows host (loopback only)"]
    API["Walk API\nNode 22, node:sqlite (WAL)\nWalkService + HTTP server"]
    DB[("SQLite\nusers, challenges, evidence,\nclaims, audit_events")]
    FB["Fiber Node B\nbackend payer\nRPC 127.0.0.1:8237"]
    FA["Fiber Node A\nparticipant stand-in wallet\nRPC 127.0.0.1:8227"]
    API --- DB
    API -- "JSON-RPC (loopback only)" --> FB
    FB == "one ChannelReady channel" ==> FA
  end

  TS["Tailscale Funnel\nHTTPS to 127.0.0.1:8787 only"]
  APP -- "HTTPS + bearer token" --> TS
  WEB -- "HTTPS + bearer token" --> TS
  TS --> API
  CKB[("CKB testnet")]
  FB -.-> CKB
  FA -.-> CKB
```

Plain-text version:

```
Phone app ──HTTPS──┐
                   ├─ Tailscale Funnel ─► Walk API (127.0.0.1:8787) ─► SQLite
Web browser ─HTTPS─┘                              │
                                                  └─ loopback JSON-RPC ─► Fiber Node B ══channel══► Fiber Node A
```

Only port 8787 is published. Fiber RPC (8227, 8237) and keys are never exposed.

## Components

| Component | Technology | Responsibility |
| --- | --- | --- |
| Mobile app | Expo SDK 57, React Native, TypeScript, Expo Router | Today dashboard, goals, free on-device challenges, communities, reward claim screen |
| Health Connect reader | `react-native-health-connect` | Reads step records after the user grants read-only access |
| Evidence policy | `src/domain/evidence.ts` | Chooses one step source (`platform-sensor-first-v1`), excludes manual, unknown, overlapping and midnight-spanning records |
| Web preview | Static HTML and one script served by the API | Sign in, challenges, communities, reward history, password change |
| Walk API | Node 22 HTTP server, `node:sqlite` | Accounts, sessions, challenges, review, claims, payout worker |
| Fiber client | Loopback JSON-RPC | Parses invoices, sends the single reward payment, verifies the preimage |
| Fiber nodes | Fiber v0.11.0-rc2 | Node B pays, Node A receives (stands in for the participant's own wallet) |

## Trust boundaries

1. **Phone to API:** bearer token over HTTPS. Passwords are scrypt-hashed server side; sessions are stored as SHA-256 hashes; sign-in is throttled per email; credentials and invoices are rejected if they appear in a URL.
2. **Health data:** the app reads steps only and sends them only when the participant explicitly chooses **Share** for a specific challenge. Health Connect source and recording-method fields are written by the recording app, so they are metadata, not proof.
3. **Reward authority:** a separate sponsor account must approve evidence on the testnet demonstration path. The participant cannot approve their own evidence.
4. **Payment authority:** only the backend payer node sends. The claim row records `send_attempted` before sending and the worker never re-sends an ambiguous attempt.
5. **Production path:** the cryptographic attestation verifier is not configured, so production activity sync and rewards stay locked (fail-closed). The human-review path is a separate set of tables and an explicit allowlist.

## Reward lifecycle

1. Participant shares reviewed, single-source Health Connect records for the challenge window.
2. Sponsor reviews and approves (or declines) on a different account.
3. Walk reports the participant eligible once approved steps reach the target (10,000).
4. Participant provides a CKB testnet invoice for exactly the reward amount (paste or QR scan).
5. Backend parses the invoice on its own node, checks currency, amount and hash, reserves budget, and queues the claim.
6. The worker sends one Fiber payment, verifies the returned preimage hashes to the invoice's payment hash, and marks the claim `paid`; budget moves from reserved to paid.
7. A second claim, a replay, or a re-review is refused and no second payment is attempted.

## Data

SQLite in WAL mode. Back up only with the online backup API (copying the file alone loses recent data). Health evidence, snapshots, the demo policy and payout invoices live under ignored paths (`backend/runtime/`, `backend/data/`) and are never committed.
