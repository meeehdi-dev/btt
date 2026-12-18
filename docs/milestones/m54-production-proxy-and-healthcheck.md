# M54 — Production proxy client IP and health check

## Context

Production logs warn that Better Auth rate limiting cannot determine a client IP and uses one shared bucket per path. `session.ip_address` is empty. The app runs behind Cloudflare (proxied) -> Traefik, and the origin accepts Cloudflare traffic only.

## Approved scope

- S1. `server/utils/auth.ts`: read the client IP only from `cf-connecting-ip`. (Parallel builder.)
- S2. Docs: ADR 0003, ADR 0036, this milestone, `PLAN.md` link, plan file.
- S3. `Dockerfile` `HEALTHCHECK` timing set to Coolify defaults. (Parallel builder.)

## Out of scope

- Unit test for the constant, Redis/secondary storage, custom rate-limit rules, backfill.
- Infra changes, `server/utils/auth-test.ts`, health endpoint changes.
- E2E tests, git writes.

## Source references

- `AGENTS.md`, `docs/llm-workflow.md`
- [ADR 0003](../decisions/0003-m1-authentication-and-database.md), [ADR 0036](../decisions/0036-coolify-source-build-deployment.md)
- Approved plan: [`plans/production-proxy-and-healthcheck.md`](../../plans/production-proxy-and-healthcheck.md)
- Approval: Mehdi, 2026-12-18.
- Origin lock runbook: `meeehdi-dev/ops` `runbooks/cloudflare.md`.

## Requirements and acceptance criteria

- Better Auth uses `CF-Connecting-IP` only (hard-coded, no fallback, no `trustedProxies`).
- The Dockerfile `HEALTHCHECK` uses `--interval=5s --timeout=5s --start-period=5s --retries=10` and the same node fetch test.
- Retained automated checks pass.

## Risks and stop conditions

- Fact (ops, 2026-12-18): the origin lock allows only Cloudflare. Without it, `CF-Connecting-IP` is spoofable and rate limiting is bypassable.
- Hypothesis: the `X-Forwarded-For` shape (`<client>, <cf-edge>`) caused the rejection. Confirm in prod.
- Health budget is about 55s to unhealthy. Long migrations in `CMD` need to run beforehand or need a raised start period for that deploy.

## Approach

Set `advanced.ipAddress.ipAddressHeaders: ['cf-connecting-ip']`. Keep the default `ipv6Subnet` /64. Dev and test fall back to 127.0.0.1 with rate limiting off. Move the Dockerfile health timing to Coolify defaults, because Coolify's own check is off and the Dockerfile `HEALTHCHECK` drives rolling deploys and Traefik routing.

## Files to modify

- `server/utils/auth.ts`, `Dockerfile` (parallel builders)
- `docs/decisions/0003-m1-authentication-and-database.md`
- `docs/decisions/0036-coolify-source-build-deployment.md`
- `docs/milestones/m54-production-proxy-and-healthcheck.md`, `PLAN.md`, `plans/production-proxy-and-healthcheck.md`

## Reuse

Better Auth `advanced.ipAddress` option. Coolify default health timing.

## Decisions and ADR links

ADR 0003 (client IP source) and ADR 0036 (traffic path and health check) amended in place (2026-12-18 Revisions lines).

## Implementation checklist

- [x] S1. Auth client IP header.
- [x] S2. Docs.
- [x] S3. Dockerfile health check timing.

## Journal

### 2026-12-18

- Plan approved by Mehdi.
- Ops confirmed the origin lock live: a direct `curl --resolve` to the origin times out; via Cloudflare it returns 200.
- Mehdi approved commit and push without a separate code review. Commits: `04d5543` chore(docker), `1094eb8` fix(auth).
- CI Check and Security were green on `1094eb8` before deploy. Coolify deployment `sazvluonc2lxsmrq9ivnpxzd` finished. Container `5e1rgvbos3ybb0dwcnalefts-20261218T224502`, image tag `1094eb8`.

## Verification

Automated (run on the final worktree, 2026-12-18, all exit 0):

- `pnpm format:check`: pass (405 files)
- `pnpm lint`: pass
- `pnpm check:duplicates`: pass (27 clones, no new vs baseline)
- `pnpm check:unused`: pass
- `pnpm typecheck` (nuxt): pass
- `pnpm typecheck:tsgo`: pass
- `pnpm test`: pass (125/125)
- `pnpm check:workflow`: pass
- `pnpm build`: pass

Manual prod checks (reported by the ops agent, 2026-12-18; sign-out/in done by Mehdi):

1. Origin lock: pass. Direct `213.32.69.86:443` times out (checked by ops earlier on 2026-12-18). `/` returns 302 and `/api/health` returns 200 via Cloudflare.
2. Optional header shape check (`X-Forwarded-For` has two values): not run. The hypothesis stays unconfirmed.
3. Rate-limit warning gone after a sign-in: pass. 0 `could not determine a client IP` lines since deploy, including after a real sign-in.
4. Newest `session.ip_address`: pass. The session created 2026-12-18T22:49:14Z stores `2a01:cb1c:148d:8100:0000:0000:0000:0000`. `/cdn-cgi/trace` gave `ip=2a01:cb1c:148d:8100:74a0:…`, so it matches as /64. Older sessions have `''` (pre-fix).
5. Spoof with `CF-Connecting-IP: 1.2.3.4`: pass. Cloudflare itself returns 403 (`server: cloudflare`) and the request never reaches the origin. The header cannot be injected from outside.
6. Rate limit: pass. 4 `POST /api/auth/sign-in/social` (`{"provider":"github"}`) in under 10s returned 200, 200, 200, 429. After 11s it returned 200. Second-network (phone) test: skipped by Mehdi. The per-visitor IP is shown by the session IP. A datacenter test from `ovh-db-1` is not possible (Cloudflare challenge 403).
7. `docker inspect`: pass. Interval 5s, Timeout 5s, StartPeriod 5s, Retries 10. Status `healthy`, FailingStreak 0.
8. Coolify log: pass. `Using the custom healthcheck from the Dockerfile` … `Attempt 2 (5 of 115 seconds) healthy` → `New container is healthy.` (about 5s, against about 30s before).

## Review status

- Plan review: Mehdi approved on 2026-12-18.
- Independent review: reviewer found no blocking findings; 3 non-blocking doc findings fixed. No saved report.
- Human code review: accepted by Mehdi on 2026-12-18.
- Milestone status: Complete.

## Fresh-session handoff

- Next step: none; milestone complete (manual production checks are recorded above).
- Plan: `plans/production-proxy-and-healthcheck.md`.

## Follow-ups

- Confirm the `X-Forwarded-For` hypothesis in prod (header shape check not run; optional).

## Closeout checklist

- [x] Approved checklist complete or explicitly deferred.
- [x] Verification evidence recorded.
- [x] Human code review accepted.
- [x] Review status updated to `Complete`.
