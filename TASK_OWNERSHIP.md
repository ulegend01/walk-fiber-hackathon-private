# Shared task ownership (Claude Code and Codex)
Update this file in the same commit as the work. Before editing a file listed under "In progress" by the other agent, stop and ask the owner. Commit only your own paths (`git add <paths>`, never `git commit -a`). Last updated 2026-12-14.

## Owners
| Area | Owner |
|---|---|
| Website deployment, website files (`website-lab/`, `backend/public/site/`, `backend/src/site-static.mjs`), Walk Web plan, hosting plan | Claude |
| Repository sanitisation and secure backups, final 1.4.11 build and release validation, payment evidence, adoption analysis, technical submission docs | Codex |
| Owner decisions (publish, deploy approval, payments, hosting spend) | [ACCOUNT IDENTIFIER REDACTED] |

## Completed
| Task | By | Commit / artefact |
|---|---|---|
| Approved website built and checkpointed | Claude | `0a99794`, tag `website-approved-2026-12-14` |
| Website server integration (inactive), 71 isolated checks, deployment and rollback docs | Claude | `4106736`, tag `website-verified-2026-12-14` |
| Independent release, protection and submission review | Codex | `RELEASE_VALIDATION_2026-12-14.md`, `BACKUP_RECOVERY_RUNBOOK.md`, `HACKATHON_EVIDENCE_PACKAGE_2026-12-14.md` (untracked at time of writing) |
| Handover documents | Claude | `97a6c7d`, `5c5439c` |

## In progress
| Task | Owner | Files |
|---|---|---|
| Website deployment (WALK_SITE via `backend/start-demo-service.mjs`, safe restart, public verification) | Claude | `backend/start-demo-service.mjs`, `website-lab/*`, `backend/public/site/*` |
| Walk Web plan, cloud migration plan (documents only) | Claude | `WALK_WEB_PLAN.md`, `HOSTING_MIGRATION_PLAN.md` |

## Blockers
- Website: physical Android phone check needs a connected phone (none connected at last check).
- Codex: GitHub upload blocked until tracked screenshots with personal data are resolved (per Codex review).
- 1.4.11 source commit must be agreed; app edits (Challenges speed, pre-join details) are in `5c5439c`, unbuilt.

## Files Codex should not expect Claude to touch
App source (`app/`, `src/`), release scripts, `package.json`, build output, `artifacts/`, backups, payment evidence docs.
