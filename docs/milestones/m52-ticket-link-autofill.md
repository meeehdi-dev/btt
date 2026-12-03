# M52 — Ticket link autofill from Jira/GitHub URLs

## Context

The human asked for ticket creation driven by a pasted Jira or GitHub link:

- the link selects the project and gives the title (the issue key);
- the release is selected automatically, or narrowed down to that project's releases;
- a ticket has a single unlabeled link, unique per user;
- changing a ticket's link moves it to the matching project.

This file logs the build.

## Approved scope

- S1. Parsing and matching module for links.
- S2. Schema, migration and API:
  - `ticket.external_url`;
  - project Jira/GitHub settings;
  - removal of `ticket_link`;
  - prefill from production data;
  - uniqueness checks.
- S3. Project configuration UI.
- S4. Create form: URL first, autofill, filtered releases, duplicate warning.
- S5. Ticket detail inline link with release reassignment; single-link display on cards, agenda and releases.
- S6. Docs: PLAN.md, ADR 0068, updated ADRs, this milestone.

## Out of scope

- Calls to the Jira or GitHub API.
- Jira configuration on clients.
- More than one Jira site per project.
- A database-level unique index on links.

## Source references

- `AGENTS.md`
- `docs/llm-workflow.md`
- `PLAN.md`
- Relevant ADRs: 0007, 0018, 0028, 0039, 0040, 0052, 0056, 0057, 0064, new 0068
- Focused approved plan: [`plans/ticket-link-autofill.md`](../../plans/ticket-link-autofill.md)
- Actual human implementation approval authority: human approved in chat on 2026-12-03 ("go"), after choosing option A (Q6). This approval explicitly covers the schema change and the destructive migration.

## Requirements and acceptance criteria

R1–R10 in the approved plan.

## Risks and stop conditions

- The migration drops `ticket_link`. Guards abort it when the data breaks any assumption. Take a production backup before deploying.
- Uniqueness is checked by the application. Concurrent identical submits could both pass (a `shortcut:` comment marks this in `server/domain/tickets.ts`).

## Approach

As in the plan, with the deviations listed in the Journal.

## Files to modify

**Schema and migration**

- `server/db/schema.ts`
- `drizzle/0013_ticket_external_url.sql`, `drizzle/meta/0013_snapshot.json`, `drizzle/meta/_journal.json`

**Shared code**

- `shared/ticket-url-match.ts` (new)
- `shared/project-link-settings.ts` (new)
- `shared/agenda.ts`

**Server**

- `server/domain/schemas.ts`, `server/domain/tickets.ts`, `server/domain/agenda.ts`
- `server/api/tickets/index.post.ts`, `index.get.ts`, `[id].get.ts`, `[id].patch.ts`, `[id].delete.ts`
- `server/api/tickets/[id]/links/*` (deleted)
- `server/api/ticket-links/lookup.get.ts` (new)
- `server/api/projects/[id].patch.ts`, `server/api/releases/index.get.ts`

**App**

- `app/composables/useTicketLink.ts` (new), `app/composables/useInlineEntityFields.ts`
- `app/components/TicketCreateForm.vue`, `TicketContextPopovers.vue`, `TicketBoardCard.vue`, `TodayAgendaEntry.vue`, `HierarchyNameColorDetailSections.vue`
- `app/pages/tickets/[id]/index.vue`, `app/pages/projects/[id]/index.vue`, `app/pages/releases/[id]/index.vue`
- `app/utils/ticket-link-label.ts`, renamed to `ticket-link-host.ts`

**Tests**

- `tests/unit/ticket-url-match.test.ts` (new), `tests/unit/project-link-settings.test.ts` (new)
- `tests/unit/tickets.test.ts`, `tests/unit/modal-autofocus.test.ts`

**Tooling**

- `.jscpd-baseline.json`

**Docs**

- `PLAN.md`
- `docs/decisions/0068-single-ticket-link-and-url-prefill.md`, `docs/decisions/README.md`
- `docs/decisions/0007`, `0018`, `0028`, `0039`, `0040`

## Reuse

- `externalUrl()` (`shared/ticket-url.ts`) for URL safety.
- `useInlineEntityFields` for the project settings fields.
- `useSelectSearchInput` and `USelectMenu` for the release pickers.
- `mutateTicket` and `applyTicketPatch` on ticket detail.
- `ownedRelease` for the release ownership check.

## Decisions and ADR links

- [ADR 0068](../decisions/0068-single-ticket-link-and-url-prefill.md) is the durable decision.
- ADRs 0007, 0018, 0028, 0039 and 0040 are updated in place, each with a 2026-12-03 Revisions line.

## Implementation checklist

- [x] S1. `shared/ticket-url-match.ts` plus unit tests.
- [x] S2. Schema, migration with guards and prefill, API, uniqueness.
- [x] S3. Project detail fields for the Jira domain, key prefixes and GitHub repository.
- [x] S4. Create form autofill, filtered releases, duplicate warning.
- [x] S5. Ticket detail inline link and reassignment; single-link display.
- [x] S6. Docs.

## Journal

### 2026-12-03 — Production data and model choice

- **Fact:** a read-only production check by the `devops` agent found:
  - 48 links, one per ticket, no labels, all Jira;
  - client VO2 on three Jira hosts;
  - Digital Fabrik on four prefixes (`JDA`, `LVMHCOM`, `PRZ`, `RI`);
  - no duplicates, and every title equal to its issue key.
- **Decision:** the human chose option A. The Jira site and a list of prefixes go on the project, and clients are unchanged.

### 2026-12-03 — Deviations from the plan

- **Prefix input:** prefixes use a comma-separated `UInput`, parsed with `parseTicketKeyPrefixes`, instead of `UInputTags`. This reuses the existing inline-field composable, which works with string drafts, unchanged.
- **Early duplicate warning:** uses a dedicated `GET /api/ticket-links/lookup` instead of a filter on `GET /api/tickets`, because the list hides archived tickets and the check must include them. A first attempt at `server/api/tickets/by-url.get.ts` clashed with the `[id]` route types in Nuxt's typed fetch, so it moved under `ticket-links/`.
- **Normalisation:** Jira issue links are rewritten as `https://<host>/browse/KEY-n` and GitHub issue links as `https://github.com/<owner>/<repo>/issues/<n>`. Other links keep their full URL, including query and fragment, because those can be meaningful (for example Google Docs tabs). The plan said "no query except `selectedIssue`" for all links.
- **Shared composable:** `useInlineEntityFields` now writes the normalised value back into the draft after a save, or after a no-op save, so that `jda ri` displays as `JDA, RI`. Name and color fields are not affected.
- **Ticket detail title rule:** when the link changes, the title is replaced only if it equals the old link's issue key and the new key differs. This implements R6/R9.

### 2026-12-03 — Duplicate-detection baseline

- **First run:** `pnpm check:duplicates` reported 10 new clones.
- **Comparison with `HEAD`:** I compared clone pairs between `HEAD` (via `git archive`) and the branch. There were 4 genuinely new pairs. All came from new owner-scoped joins in `server/domain/tickets.ts` and from the `tickets/index.post.ts` header.
- **Fix:** I rewrote those queries as `inArray` subqueries and folded URL normalisation into `uniqueTicketUrl`. Afterwards, no clone pair exists that is absent from `HEAD`.
- **Baseline refresh:** the remaining 6 were existing pairs whose fingerprints shifted with edited lines (client/project patch, project delete/patch, agenda/search/time-entries). I refreshed the baseline with `jscpd --update-baseline`: 6 fingerprints moved and 8 were removed, including the deleted `/links` endpoint clones.

### 2026-12-03 — Review fixes

Corrective pass on [`reviews/ticket-link-autofill-20261203T114423Z.md`](../../reviews/ticket-link-autofill-20261203T114423Z.md), authorised by the human in chat ("corrige tout").

- **SP1 (fixed):** `useTicketLink` now matches against active projects (`GET /api/projects`). Releases only narrow the candidates.
  - Create form: a recognised project with no active release shows "Create a release first". Its button opens the release step with that project preselected (`createPrerequisite` carries the project id, and `TicketCreateModal.startHierarchy` jumps to the release step).
  - Ticket detail: the same case shows "has no active release. Create one first." and does not save.
- **SP2 (accepted deviation):** the server does not re-run project matching on PATCH. The app always sends the reassigned `releaseId` with the link. The plan's server-side safety net is recorded as a follow-up.
- **SP3 (fixed):** ADR 0020 drops the optional-label clause and points to ADR 0068.
- **SP4 (fixed):** the ticket-detail open button has a tooltip and an accessible name with the link's host.
- **SP5 (recorded):**
  - (a) Prefixes allow `_`, which is valid in Jira keys. The validation message now says so.
  - (b) The migration has two extra guards: host + prefix shared by two projects, and links the SQL cannot normalise (ST3).
  - (c) The shared inline-field change also trims names after a no-op save on client, project and release pages. This is benign.
- **ST1 (fixed):** in the create form, the `initialReleaseId` watcher and `canSubmit` accept only releases allowed by the link (`candidateReleases`). The release rule moved to the shared, tested `linkReleaseChoice`, and it re-runs when the release list refreshes.
- **ST2 (fixed):** `POST /api/tickets` checks the session before reading the body. A test fails if this order is reversed. I verified that by temporarily swapping the order back.
- **ST3 (fixed):** the migration aborts on GitHub issue links and on `selectedIssue` links. The SQL canonicalises only Jira `/browse/` links. Production has neither form.
- **ST4 (fixed):**
  - The title and release rules are pure functions in `shared/ticket-url-match.ts` (`nextTicketTitle`, `linkReleaseChoice`), with unit tests for R4/R6/R9.
  - New `tests/unit/ticket-link-api.test.ts` uses a fake pg client to assert, on the generated SQL:
    - ticket-link uniqueness is owner-scoped and includes archived tickets;
    - the project-claim check covers only the user's active projects;
    - the lookup endpoint validates its input and requires a session;
    - POST checks auth before the body.
- **ST5 (fixed):** project claims count only active projects under active clients. The check runs only when a link setting changes or the project is restored (`archived: false`), so a restore that collides is rejected.
- **ST6 (fixed):** ticket detail applies the normalised `externalUrl` returned by PATCH.
- **ST7 (fixed):** the general error alert is hidden by the `linkError` state, not by its title text.
- **Duplicate baseline:** restoring the ST2 auth-first order recreates the header shape of `clients/index.post.ts` in `tickets/index.post.ts` (imports, `requireUserId`, `decodeBody`). This is the same accepted handler pattern as the existing clients/projects POST pair, so I refreshed the baseline again.

## Verification

All checks were run on the final worktree on 2026-12-03.

| Check                   | Result                                                                                                                   |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `pnpm format:check`     | pass. First run failed on the generated drizzle meta JSON and the plan, which I then formatted.                          |
| `pnpm lint`             | pass. First run warned `consistent-function-scoping` in `uniqueProjectLinkSettings`; I moved the helper to module scope. |
| `pnpm check:duplicates` | pass after the baseline refresh (see Journal).                                                                           |
| `pnpm check:unused`     | pass.                                                                                                                    |
| `pnpm typecheck`        | pass. First runs failed on Vue template narrowing inside slots and on the `tickets/by-url` route clash, both fixed.      |
| `pnpm typecheck:tsgo`   | pass.                                                                                                                    |
| `pnpm test`             | pass: 24 files, 116 tests.                                                                                               |
| `pnpm build`            | pass.                                                                                                                    |
| `pnpm check:workflow`   | pass.                                                                                                                    |
| `git diff --check`      | pass.                                                                                                                    |

**Migration on a disposable database.** I ran `pnpm db:migrate` on an agent-started `postgres:18-alpine` container (`btt-mig-verify`, 127.0.0.1:55432, `--rm`).

- The database was migrated to 0012 and seeded to mirror production:
  - 3 projects of one client, plus a no-link project;
  - 4 prefixes on Digital Fabrik;
  - `/jira/browse/`, `selectedIssue`, upper/lower-case and trailing-slash variants;
  - a second user with the same Jira link;
  - a non-Jira link with a label;
  - tickets without links.
- 0013 applied cleanly:
  - Bali got `vo2group.atlassian.net {BAL}`, Digital Fabrik `lvmh-maisons.atlassian.net {JDA,LVMHCOM,PRZ,RI}` and Diptyque `diptyqueparis.atlassian.net {TP2}`.
  - Every Jira link became `https://<host>/browse/KEY-n`.
  - The Google Docs link was kept whole, and tickets without links stayed `NULL`.
  - `ticket_link` was dropped.
- Each guard was tested on a seed built to break it. Each aborted with its message and left `ticket_link` present and `external_url` absent: two links on one ticket, two Jira hosts on one project, the same normalised link on two tickets of one user, and the same host + prefix on two projects.
- Domain checks against the migrated data, using a throwaway vitest file that was not committed:
  - `uniqueTicketUrl` rejects `…/jira/browse/jda-862` for the owner, and allows it for the ticket itself and for another user;
  - `uniqueTicketUrl` normalises new links;
  - `uniqueProjectLinkSettings` rejects an overlapping prefix on another project of the same user, and allows a different host, the project itself, and other users.
- **Cleanup:** I stopped the container and confirmed it is gone and port 55432 is free. The user-owned `code-postgres17-1` and `code-postgres18-1` containers were not touched.

**Review-fix checks** (final worktree, 2026-12-03): `format:check`, `lint`, `check:duplicates` (after the refresh), `check:unused`, `typecheck`, `typecheck:tsgo`, `test` (25 files, 125 tests), `build`, `check:workflow` and `git diff --check` all pass.

I re-ran migration 0013 on a fresh agent-owned `postgres:18-alpine` container (`btt-mig-verify`, 127.0.0.1:55432) using the same production-shaped seed.

- The `drizzle-kit migrate` run succeeds and gives the same prefill and normalised links.
- The new guard aborts on a GitHub issue link and on a `selectedIssue` link.
- The earlier guards still abort as before.
- A throwaway, uncommitted real-database test confirms:
  - the owner-scoped duplicate rejection;
  - another user can use the same link;
  - an active project's prefix blocks another project, but no longer does once it is archived.

The container was stopped and port 55432 is free. The user-owned Postgres containers were not touched.

**Manual checks (human-owned, pending):**

- [ ] After migrating a copy of the production data, Digital Fabrik shows `lvmh-maisons.atlassian.net` and `JDA, LVMHCOM, PRZ, RI`, and the 48 links are visible.
- [ ] Paste `https://lvmh-maisons.atlassian.net/browse/RI-700` in New ticket: the title is `RI-700`, and the release is selected when Digital Fabrik has exactly one active release.
- [ ] A project with two active releases shows only those two in the picker.
- [ ] Paste a link to a configured project that has no active release: "Create a release first" opens the release step for that project.
- [ ] Pasting an existing link (for example `JDA-862`) shows the "already used" alert and disables Create.
- [ ] An unknown URL shows the "No project matches" hint, and creation stays manual.
- [ ] Editing the title and then changing the link keeps the edited title.
- [ ] On ticket detail, changing a Jira link to another project's issue moves the ticket (automatically, or through the release picker). Clearing the link works.
- [ ] A GitHub issue URL on a project configured with `owner/repo` gives `repo#123`.
- [ ] Board, release and agenda cards show the link icon and open the link in a new tab.

## Review status

- Plan review: human approved in chat on 2026-12-03.
- Independent review report / exact comparison scope: pending.
- Human code review: pending.
- Milestone status: in progress.

## Fresh-session handoff

- Next mode: Review / human code review.
- Absolute saved plan input: `/Users/mehdi/.herdr/worktrees/btt/feat-ticket-creation-rework/plans/ticket-link-autofill.md`
- Scope: S1–S6 and the review fixes (SP1–SP5, ST1–ST7) are built, and all automated checks pass. The human asked for the work to be committed and pushed. Manual checks are pending.

## Follow-ups

- Optional server-side check that a PATCHed link's project matches the ticket's release (review SP2).

- If concurrent ticket creation ever matters, add `ticket.user_id` with a unique `(user_id, external_url)` index.
- Optionally switch the prefix field to `UInputTags` if the inline-field composable gains array drafts.

## Closeout checklist

- [ ] Approved checklist complete or explicitly deferred.
- [ ] Verification evidence recorded.
- [ ] Human code review accepted.
- [ ] Review status updated to `Complete`.
