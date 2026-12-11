# Fiber resources assessment (2026-12-11)

Written for the owner to review. Web details below come from a summarising reader, so treat them as second-hand and check the linked pages before quoting them. Nothing was downloaded, installed or run against live nodes.

## What Walk runs today
Both Walk Fiber nodes (A: faucet payer, B: Walk backing) report **Fiber 0.11.0-rc2, commit b6f722f (2026-12-02), feature CHANNEL_V2_REQUIRED**. Walk is therefore already on the V2 channel protocol and newer than the v0.11.0-rc1 release in the brief. No migration is needed or proposed. Nodes, identities and channels were not touched.

## Resource by resource
| Resource | What it is | Relevance to Walk | Risk | Decision |
|---|---|---|---|---|
| Fiber v0.11.0-rc1 release | V2 becomes the only channel protocol, DB epoch change, watchtower RPC field change, Hosted LSP runtime added. Release candidate, devnet/testnet only. | Already running rc2. Release notes explain why upgrades need data-dir backups and why unfinished V1 channels block migration. | Further RCs may change RPC types. | Stay on rc2. Record the version in the submission. |
| Hosted LSP docs / Nervos Talk thread | Service that holds channels for end users and relays payments. The specific forum thread was not found; the official docs are on fiber.world. | Would let each user hold their own channel in future. Not needed for two-node reward payments. | Not trustless (LSP holds upstream payments while buffering); RC-only. | Roadmap item, not hackathon scope. |
| joii2020/fiber-lsp-sdk-ts | Community TypeScript SDK for the Hosted LSP. | Only relevant after the LSP decision above. | Small, single maintainer, tied to an RC, install claim unverified. | Not adopted. |
| truthixify/fiber-forge | One-command local Fiber network (needs Docker). Windows unverified. | Could give judges a reproducible local network. | Docker is not installed here and free RAM was about 0.8 GB during a build, so it was not downloaded or tested. | Not evaluated. Possible later for reproducibility on a Linux/macOS machine. |
| fiber.world UDT docs (transfer-stablecoin; cwbtc-payment page does not exist) | How to open UDT channels and pay a token. Written for v0.10.1. | Would let Walk pay a stable asset instead of CKB. | Extra reserve (about 185 CKB per participant), whitelist config, different invoices. | Future. Not added only for feature count. |
| susd.truthixify.dev | Page only showed a title; the YAML/JSON files were not reachable. | Unknown. | n/a | Not assessed. |
| FiberDevs X post | Login-walled; not read. | n/a | n/a | Not assessed. |

## Honest status vocabulary for the submission
- **Genuine public testnet between Walk's own nodes:** faucet payments and reward payouts (documented in FIBER_TESTNET_PAYMENT_PROOF.md).
- **Genuine independent external node:** not demonstrated. No outside node has paid or been paid.
- **Internal ledger:** in-app wallet balances and campaign escrow are Walk's own accounting; credits are not Fiber transactions until a Fiber payment settles.
- **Mock:** the isolated test instance uses a mock Fiber RPC so tests never move real funds.
- **Mock/devnet via Fiber Forge:** not done.

## Machine check before any future PoC
Docker: not installed. Disk: 117 GB free. RAM: about 15 GB total, 0.8 GB free while the Android build ran.
