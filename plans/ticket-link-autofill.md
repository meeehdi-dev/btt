# Ticket creation from a Jira/GitHub link

## Context and references

Request from the human, 2026-12-03:

- A ticket has at most one link, with no label.
- When a link is pasted while creating a ticket, the app finds the right project, and the ticket key (for example `JDA-862`) becomes the title.
- If the project has exactly one active release, that release is selected. If it has several, the release list shows only that project's releases.
- Without a recognised link, creation stays manual.
- GitHub issue links work the same way.
- The migration fills the Jira configuration from the existing data.
- Originally the Jira domain was to go on the client and the prefix on the project. That changed after the production check; see Q6.

Facts:

- Production database, read-only queries by the `devops` agent on 2026-12-03:
  - There are 195 tickets and 48 `ticket_link` rows. Every ticket with links has exactly one, and every `label` is null.
  - One user. Nothing is archived (tickets, releases, projects, clients).
  - Every link is Jira. The mapping is:

    | Client | Project         | Jira host                     | Prefixes (tickets)                               |
    | ------ | --------------- | ----------------------------- | ------------------------------------------------ |
    | VO2    | Bali Catamarans | `vo2group.atlassian.net`      | `BAL` (1)                                        |
    | VO2    | Digital Fabrik  | `lvmh-maisons.atlassian.net`  | `JDA` (12), `LVMHCOM` (10), `PRZ` (1), `RI` (14) |
    | VO2    | Diptyque        | `diptyqueparis.atlassian.net` | `TP2` (10)                                       |

  - No project has more than one host, and no host + prefix pair belongs to more than one project.
  - Every URL yields a key with `/browse/KEY-n` or `/jira/browse/KEY-n` (6 URLs use the latter). No URL uses `selectedIssue`.
  - There are no duplicates, whether by raw URL, normalised URL or Jira key.
  - All 48 titles are exactly the key.
- Current creation flow:
  - UI: `app/components/TicketCreateForm.vue`, opened by `TicketCreateModal.vue` from `tickets/index.vue`, `agenda.vue` and `releases/[id]/index.vue`.
  - API: `server/api/tickets/index.post.ts`, decoded with `TicketCreate` in `server/domain/schemas.ts`.
- Links live in `ticket_link` (`server/db/schema.ts:136`).
  - They are served by the `tickets/[id]/links` endpoints (POST, PATCH, DELETE), `tickets/[id].get.ts`, `tickets/index.get.ts` and `server/domain/agenda.ts`.
  - They are shown by `TicketContextPopovers.vue` (board cards, agenda, releases) and by the "External links" section of `app/pages/tickets/[id]/index.vue`.
- `GET /api/releases` returns each release with its project and client. The create form and the ticket-detail release picker already load it.
- The `ticket` table has no user column. Ownership goes ticket → release → project → client → `user_id`.
- `PLAN.md:18` lists "Jira or API integrations" as out of scope. This plan stays inside that limit: it only reads the URL, with no call to Jira or GitHub and no token. As a result, the title becomes the key, not the Jira summary.

Relevant ADRs: 0007 (ticket model), 0018 (ticket context), 0040 (inline editing on ticket detail), 0056 (creation in modals), 0057 (sibling UI consistency), 0064 (manual testing).

## Requirements and acceptance criteria

- **R1. Project configuration.** A project has three optional fields, editable inline on the project detail page:
  - `jiraDomain`: a hostname, stored in lower case.
  - `ticketKeyPrefixes`: a list, for example `JDA, LVMHCOM, PRZ, RI`, stored in upper case. Each prefix matches `^[A-Z][A-Z0-9]+$`.
  - `githubRepository`: `owner/repo`, stored in lower case.

  A user cannot have two projects with the same Jira host + prefix pair, or two projects with the same GitHub repository. Saving such a duplicate returns a clear error naming the other project. Clients are unchanged.

- **R2. Single link.**
  - A ticket has a single optional `externalUrl` (http/https, validated on the server).
  - The `ticket_link` table and the `/links` endpoints are removed.
  - The migration copies the existing 48 links into `ticket.external_url`, normalised as in R8.
- **R3. Recognition.** In the creation form, the link field comes first.
  - A Jira URL is recognised when its host equals a project's `jiraDomain` and its prefix is in that project's `ticketKeyPrefixes`. Accepted forms: `/browse/KEY-123`, `/jira/browse/KEY-123`, `?selectedIssue=KEY-123`.
  - A GitHub URL `github.com/owner/repo/issues/123` is recognised when `owner/repo` equals a project's `githubRepository`.
- **R4. Autofill.**
  - The title becomes `KEY-123` for Jira and `repo#123` for GitHub.
  - If the project has exactly one active release, it is selected.
  - If it has several, the release picker lists only that project's releases.
  - If it has none, the existing "create a release" prerequisite is shown.
- **R5. Manual fallback.** If the field is empty, or the link is a valid URL that is not recognised, the form works as it does today (with a single link). A short hint says that no project matched.
- **R6. Manual title is kept.** The title stays editable. Changing the link overwrites the title only if the user has not edited it by hand since the last autofill.
- **R7. Display.** The single link is shown with its hostname, no label:
  - on ticket detail, as an inline-editable field (ADR 0040);
  - on board cards, in the agenda and on releases.
- **R8. One link, one ticket.**
  - Two tickets of the same user cannot share a link. Archived tickets count too.
  - The link is normalised before it is compared or stored:
    - lower-case scheme and host;
    - fragment removed, query removed except `selectedIssue`, no trailing slash;
    - a recognised Jira link is rewritten as `https://<host>/browse/KEY-123`, so the `/jira/browse/` and `selectedIssue` forms become the same key.
  - Creating or editing a ticket with a link that is already in use fails with an error naming the existing ticket.
  - The form shows that error as soon as the link is pasted.
- **R9. Changing a ticket's link.**
  - Changing the link of an existing ticket re-runs the recognition.
  - If the matched project differs from the ticket's current project, the release is reassigned with the R4 rules: chosen automatically when there is a single active release, otherwise picked by the user from that project's releases before saving.
  - The title follows R6. The ticket's original title counts as "edited by hand" unless it equals the key of the old link.
- **R10. Migration prefill.** The migration fills `project.jira_domain` and `project.ticket_key_prefixes` from the existing links, deriving them per project from the hosts and prefixes found. In production, this yields exactly the table above.

## Non-goals

- Calls to the Jira or GitHub API: no fetched titles, no tokens.
- Ticket search or import from Jira or GitHub.
- Jira configuration on the client, or several Jira hosts for one project. Neither is needed by current data.
- Configuring a project from the ticket create form. It is done on the project detail page only.
- A database unique index on `ticket.external_url` (see Approach §3).

## Approach

1. **One pure module**, `shared/ticket-url-match.ts`, unit-tested.
   - `normalizeTicketUrl(url)` normalises a URL as in R8.
   - `matchTicketUrl(url, projects)` takes `projects: { id, jiraDomain, ticketKeyPrefixes, githubRepository }[]` and returns `{ projectId, title, url } | null`.
   - It reuses `externalUrl()` from `shared/ticket-url.ts` for validation.
   - The client uses it for autofill. The server uses it to normalise links, and also to re-run matching when the link changes, as a safety net.
2. **Data for the form.**
   - `GET /api/releases` gains `projectId` (already present in `release`), `projectJiraDomain`, `projectTicketKeyPrefixes` and `projectGithubRepository`.
   - The create form and the ticket-detail page already load this list, so matching runs on the client with no new endpoint.
3. **Uniqueness, checked in the application.**
   - An owner-scoped helper, `findTicketByUrl(userId, url, exceptTicketId?)`, runs inside the create/update transaction. It uses the existing ticket → release → project → client join.
   - The form calls `GET /api/tickets?externalUrl=…` (an owner-scoped filter on the existing list endpoint) to warn early.
   - Why no global unique index: `ticket` has no `user_id`, so a global index would let one user detect another user's links.
   - `shortcut: no DB-level uniqueness, a concurrent double submit could create a duplicate; add ticket.user_id + unique (user_id, external_url) if multi-user concurrency ever matters.`
   - The same application check enforces project Jira/GitHub uniqueness (R1).
4. **Schema and migration** (one migration, `drizzle/0013_*.sql`, generated and then edited by hand):
   1. Add `project.jira_domain text`, `project.ticket_key_prefixes text[] not null default '{}'`, `project.github_repository text` and `ticket.external_url text`.
   2. Guard: raise an exception if any ticket has more than one `ticket_link`, if a project would get more than one Jira host, or if two tickets would end up with the same normalised URL. Production passes all three.
   3. Copy the links. Jira URLs containing `/browse/KEY-n` are rewritten to `https://<lower(host)>/browse/KEY-n`. Other URLs are copied unchanged, with only the trailing slash removed.
   4. Prefill projects from the copied URLs: `jira_domain` is the single host, and `ticket_key_prefixes` is the sorted distinct list of prefixes.
   5. `drop table ticket_link`.
5. **API.**
   - `TicketCreate` and `TicketUpdate` accept `externalUrl?: string | null`. The server normalises it and checks it is unique (§3).
   - `ProjectUpdate` accepts `jiraDomain`, `ticketKeyPrefixes` and `githubRepository`, all nullable or emptyable, and validated.
   - Delete `server/api/tickets/[id]/links/*`.
   - The list, detail and agenda responses return `externalUrl: string | null` instead of `links` / `externalLinks`.
   - `tickets/[id].delete.ts` no longer deletes links.
6. **UI.**
   - `TicketCreateForm`:
     - the URL field goes on top and gets the autofocus;
     - recognition and the duplicate warning run on input or paste;
     - the release picker is filtered to the matched project and auto-selects when there is a single release;
     - the link sub-modal and the label are removed.
   - Ticket detail: the "External links" section becomes one inline URL field. On save it applies R9; when the project changes and there are several releases, it shows the filtered release picker.
   - `TicketContextPopovers`: a single link button instead of the popover list.
   - Project detail: three inline fields next to name and color. Prefixes use Nuxt UI `UInputTags` (present in the installed version).
7. **Docs.**
   - `PLAN.md`: a single link, URL recognition with no API, Jira/GitHub configuration on the project.
   - New ADR 0068, "Single ticket link and URL-based ticket prefill", added to the index.
   - Update the link mentions in 0007, 0018 and 0040.
   - Record the work in milestone `docs/milestones/m52-ticket-link-autofill.md`.

## Files to modify

- **Schema and migration:** `server/db/schema.ts`, new `drizzle/0013_*.sql` plus `drizzle/meta/*`.
- **Domain and API:**
  - `server/domain/schemas.ts`, `server/domain/tickets.ts`, `server/domain/agenda.ts`
  - `server/api/tickets/index.post.ts`, `index.get.ts`, `[id].get.ts`, `[id].patch.ts`, `[id].delete.ts`
  - delete `server/api/tickets/[id]/links/`
  - `server/api/projects/[id].patch.ts`, `server/api/projects/[id].get.ts`, `server/api/releases/index.get.ts`
- **Shared code:** new `shared/ticket-url-match.ts`, `shared/agenda.ts`.
- **UI:**
  - `app/components/TicketCreateForm.vue`, `TicketContextPopovers.vue`, `TicketBoardCard.vue`, `TodayAgendaEntry.vue`
  - `app/pages/tickets/[id]/index.vue`, `app/pages/projects/[id]/index.vue`, `app/pages/releases/[id]/index.vue`
  - `app/utils/ticket-link-label.ts`, which becomes a hostname helper or is removed
- **Tests:**
  - `tests/unit/tickets.test.ts` (schemas)
  - new `tests/unit/ticket-url-match.test.ts`
  - `tests/unit/modal-autofocus.test.ts` (autofocus moves from the title to the URL)
- **Docs:** `PLAN.md`, `docs/decisions/0068-*.md`, `docs/decisions/README.md`, `0007`, `0018`, `0040`, `docs/milestones/m52-ticket-link-autofill.md`.

## Reuse

- `externalUrl()` in `shared/ticket-url.ts` for validation.
- `useSelectSearchInput` and `USelectMenu`, already used by the release pickers.
- The inline field pattern from `HierarchyNameColorDetailSections` and the ticket-detail title.
- `ownedRelease()` for the release ownership check (unchanged).
- `invalidateMutation` and `reportWrite` for refreshing data and showing toasts.

## Steps

- [ ] **S1. Matching module.** `shared/ticket-url-match.ts` plus unit tests:
  - Jira `/browse/`, `/jira/browse/` and `selectedIssue` URLs;
  - case of host and prefix;
  - a prefix shared by projects on different hosts;
  - GitHub issues (`repo#123`);
  - no match;
  - normalisation (query, fragment, trailing slash).
- [ ] **S2. Schema, migration and API.** Columns, guards, data copy and prefill, drop of `ticket_link`, schemas, endpoints, uniqueness checks. Check the migration on a disposable Postgres seeded like production: 3 projects, 4 prefixes on one of them, 6 `/jira/browse/` URLs, tickets with no link.
- [ ] **S3. Project configuration UI.** The three inline fields on project detail.
- [ ] **S4. Creation form.** URL field, autofill of title and release, filtered list, duplicate warning.
- [ ] **S5. Ticket detail and display.** Single inline link with R9 reassignment; popovers, cards, agenda, releases.
- [ ] **S6. Docs.** PLAN.md, ADR 0068, updated ADRs, milestone m52.

Order: S1, then S2. After that, S3, S4 and S5 are independent of each other.

## Verification

Automated checks, run on the final worktree:

- `pnpm format:check`
- `pnpm lint`
- `pnpm check:duplicates`
- `pnpm check:unused`
- `pnpm typecheck`
- `pnpm typecheck:tsgo`
- `pnpm test`
- `pnpm build`
- `pnpm check:workflow`
- `git diff --check`
- `pnpm db:migrate` against a disposable, agent-owned Postgres container (removed afterwards), seeded as in S2. Then check with SQL that:
  - the project prefill matches the production table;
  - the URLs are normalised;
  - no link is lost;
  - each guard raises an error on a seed built to break it.

Manual checks, done by the human (pending):

1. After migrating a copy of the production data, Digital Fabrik shows `lvmh-maisons.atlassian.net` and `JDA, LVMHCOM, PRZ, RI`, and the 48 links are visible.
2. Paste `https://lvmh-maisons.atlassian.net/browse/RI-700`: the title is `RI-700` and the Digital Fabrik release is selected if it is the only active one.
3. Same with a project that has two active releases: the picker shows only those two.
4. Paste a link that is already used (for example an existing `JDA-862`): an error names the existing ticket, and creation is blocked.
5. Unknown URL: the hint appears and creation stays manual.
6. Edit the title, then change the link: the title is not overwritten.
7. On an existing ticket, replace a Jira link with one from another project: the release is reassigned, or chosen from that project's releases.
8. A GitHub issue URL on a project configured with `owner/repo` gives `repo#123`.

## Risks and stop conditions

- The migration is destructive (`ticket_link` is dropped).
  - The guards abort it if the data does not match the assumptions.
  - Take a production backup before deploying (the human's responsibility).
- Removing the `/links` endpoints changes the API. Its only consumer is this app (to be confirmed with a grep in S2).
- Uniqueness is checked in the application, not in the database (see the shortcut in Approach §3).
- Stop and ask if:
  - the migration's data copy or prefill is not straightforward after generation;
  - a link consumer outside the files listed here shows up.

## Finding disposition and open questions

Human decisions, 2026-12-03:

- **Q1. Decided:** a GitHub ticket's title is `repo#123`.
- **Q2. Decided:** GitHub is configured as `owner/repo` on the project.
- **Q3. Decided:** one link cannot belong to two tickets (R8).
- **Q4. Decided:** changing a ticket's link also re-resolves its release (R9).
- **Q5. Decided:** the migration fills the configuration directly from the existing data, after a check against production (R10). The check is done; see Facts.
- **Q6. Decided (option A):** the Jira domain and a list of prefixes live on the project; clients are unchanged. This replaces the original "domain on the client, one prefix per project" model, which production data contradicts: VO2 uses 3 hosts and Digital Fabrik uses 4 prefixes.

No open questions.

## Approval and fresh-session handoff

- Human plan approval: approved in chat on 2026-12-03 ("go"), after option A was chosen. This approval explicitly covers the schema change and the destructive migration (`drop table ticket_link`).
- Next mode: Build after approval, starting with S1.
- Absolute input: `/Users/mehdi/.herdr/worktrees/btt/feat-ticket-creation-rework/plans/ticket-link-autofill.md`.
