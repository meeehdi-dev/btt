# Production proxy client IP and health check

Approved by Mehdi on 2026-12-18. Milestone log: [M54](../docs/milestones/m54-production-proxy-and-healthcheck.md).

## Problem

Prod logs show `[Better Auth]: Rate limiting could not determine a client IP and is falling back to a single shared per-path bucket`. `session.ip_address` is empty in prod.

Hypothesis (to confirm in prod): behind Cloudflare -> Traefik, `X-Forwarded-For` is `<client>, <cf-edge>`. Better Auth 1.7.30 `getIP` accepts a header only if it holds exactly one valid IP when `trustedProxies` is unset, so it rejected the header.

## Scope

- S1. `server/utils/auth.ts`: add `advanced.ipAddress.ipAddressHeaders: ['cf-connecting-ip']`. Hard-coded: no env switch, no XFF fallback, no `trustedProxies`, default `ipv6Subnet` /64. Dev/test fall back to 127.0.0.1 and rate limiting is off.
- S2. Docs: ADR 0003 and ADR 0036 amendments, M54, `PLAN.md` link, this plan.
- S3. `Dockerfile` `HEALTHCHECK` timing: `--interval=5s --timeout=5s --start-period=5s --retries=10` (was 30s/5s/60s/3), same node fetch test.

## Facts

- Origin lock (confirmed live by ops 2026-12-18): iptables chain `OPS_CF_ORIGIN` on `ovh-app-1` (jumped from `DOCKER-USER` after CrowdSec) lets only Cloudflare IPs open new connections to tcp 80/443 and udp 443 on the public NIC, since 2026-11-28. Ops `bin/audit` (`check_cloudflare`) verifies it and that the CIDRs match cloudflare.com/ips-*. Direct `curl --resolve` to the origin times out; via Cloudflare it returns 200. Traefik `trustedIPs` are the Cloudflare ranges. Runbook: `meeehdi-dev/ops` `runbooks/cloudflare.md`. `sails-api` trusts `CF-Connecting-IP` under the same lock.
- Coolify's own health check is disabled for btt. The Dockerfile `HEALTHCHECK` drives rolling deploys (Coolify waits for healthy) and Traefik routing (no routing to starting or unhealthy containers). Budget is about 55s to unhealthy. `CMD` runs `scripts/migrate.mjs` first, so long migrations must run beforehand or need a raised start period for that deploy.

## Out of scope

Unit test for the constant, Redis/secondary storage, custom rate-limit rules, backfill, infra changes, `auth-test.ts`, health endpoint changes.

## Checks

`pnpm format:check`, `pnpm check:workflow` and the other retained gates. Manual prod checks are owner-run and pending (see M54).
