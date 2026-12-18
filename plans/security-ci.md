# Security CI (Trivy)

Approved by the owner on 2026-12-18. Milestone log: [M53](../docs/milestones/m53-security-ci.md).

## Scope

- S1. Add `.github/workflows/security.yml`, copied from `meeehdi-dev/piano`: Trivy `fs` scan (vuln, secret, misconfig; HIGH/CRITICAL; ignore-unfixed; exit code 1) on push to `main`, pull requests, weekly cron and manual dispatch. Read-only permissions, pinned SHAs, no dependency install.
- S2. Add `.trivyignore.yaml`, copied from piano: `tar@7.5.24` CVEs, build-time only (`nitropack > @vercel/nft > @mapbox/node-pre-gyp@2`), expiring 2027-02-01.
- S3. Harden `.github/workflows/check.yml`: pin action SHAs, top-level `permissions: contents: read`, `persist-credentials: false`.
- S4. Docs: amend ADR 0036, add M53, link it in `PLAN.md`, save this plan.
- `.github/dependabot.yml` already covers npm and github-actions with a 7-day cooldown: unchanged.

## Checks

`pnpm format:check`, `pnpm check:workflow`. CI results are pending.
