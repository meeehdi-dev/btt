# M53 — Security CI (Trivy)

## Context

The owner approved a Trivy repository scan in CI, copied from `meeehdi-dev/piano`, and pinned action SHAs in the existing check workflow. Dependabot already runs for npm and github-actions (weekly, cooldown 7 days).

## Approved scope

- S1. `.github/workflows/security.yml`.
- S2. `.trivyignore.yaml`.
- S3. Pin and harden `.github/workflows/check.yml`.
- S4. ADR 0036 amendment, this milestone, `PLAN.md` link, plan file.

## Out of scope

- Installing Trivy locally.
- Dependency changes, E2E tests, git writes.
- Changes to `.github/dependabot.yml`.

## Source references

- `AGENTS.md`, `docs/llm-workflow.md`
- [ADR 0036](../decisions/0036-coolify-source-build-deployment.md)
- Approved plan: [`plans/security-ci.md`](../../plans/security-ci.md)
- Approval: owner approved in chat on 2026-12-18.

## Requirements and acceptance criteria

- The security workflow has the triggers, permissions, pins and Trivy inputs listed in the plan.
- `check.yml` pins all three actions to verified SHAs.
- `pnpm format:check` and `pnpm check:workflow` pass.

## Risks and stop conditions

- The `.trivyignore.yaml` list is copied from piano. Confirm it against the first CI scan: extra CVEs may fail the scan, and unused entries may be removed.
- Dependabot does not bump the Trivy `version` input. Update it by hand. Never use Trivy v0.69.4–v0.69.6 or non-v-prefixed trivy-action tags (GHSA-69fq-xp46-6x23).

## Approach

Copy piano's workflow and ignore file unchanged (no btt adaptation was needed). Verify SHAs with `gh api repos/<owner>/<repo>/git/ref/tags/<tag>`, dereferencing annotated tags.

## Files to modify

- `.github/workflows/security.yml` (new)
- `.trivyignore.yaml` (new)
- `.github/workflows/check.yml`
- `docs/decisions/0036-coolify-source-build-deployment.md`
- `docs/milestones/m53-security-ci.md`, `PLAN.md`, `plans/security-ci.md`

## Reuse

Piano's security workflow and ignore file.

## Decisions and ADR links

[ADR 0036](../decisions/0036-coolify-source-build-deployment.md) amended in place (2026-12-18 Revisions line).

## Implementation checklist

- [x] S1. Security workflow.
- [x] S2. Trivy ignore file.
- [x] S3. Check workflow pins and permissions.
- [x] S4. Docs.

## Journal

### 2026-12-18

- Automated security fixes were turned on by the main chat after owner approval: `gh api -X PUT repos/meeehdi-dev/btt/automated-security-fixes`.
- `pnpm-lock.yaml` has `tar@7.5.24` through `@mapbox/node-pre-gyp@2.0.3` (confirmed), which matches the ignore scope.
- SHAs verified: `actions/checkout` v7.0.1 `3d3c42e5…` (commit), `pnpm/action-setup` v6.1.1 `73e46992…` (annotated tag dereferenced), `actions/setup-node` v7.2.0 `8fccf151…` (commit).
- `.github/dependabot.yml` verified: npm and github-actions, cooldown 7. Unchanged.

## Verification

- `pnpm format:check`: pass (403 files correctly formatted)
- `pnpm check:workflow`: pass (workflow documentation structure complete)
- Review fixes (2026-12-18): corrected the ADR 0036 path; extended the Trivy comment with the non-`v`-prefixed tag warning. Both checks re-run and pass.
- First CI Trivy scan and ignore-list confirmation: pending (CI).
- Manual checks: pending (human).

## Review status

- Plan review: owner approved in chat on 2026-12-18.
- Independent review report / exact comparison scope: pending.
- Human code review: pending.
- Milestone status: in progress.

## Fresh-session handoff

- Next mode: Review / human code review.
- Plan: `plans/security-ci.md`.

## Follow-ups

- Confirm `.trivyignore.yaml` against the first CI scan.
- Revisit the `tar` entries by 2027-02-01 or when `@vercel/nft` moves to node-pre-gyp v3.

## Closeout checklist

- [ ] Approved checklist complete or explicitly deferred.
- [ ] Verification evidence recorded.
- [ ] Human code review accepted.
- [ ] Review status updated to `Complete`.
