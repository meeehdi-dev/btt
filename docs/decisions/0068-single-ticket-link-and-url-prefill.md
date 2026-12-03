# ADR 0068: Single ticket link and URL-based ticket prefill

- Status: Accepted
- Date: 2026-12-03
- Supersedes: None
- Superseded by: None

## Context

- Most tickets mirror an issue from an external tracker: Jira, and sometimes GitHub.
- Creating one meant picking the release by hand, typing the issue key as the title, and then adding the link in a separate dialog.
- Production data, read-only check on 2026-12-03:
  - 48 of 195 tickets have links. Each has exactly one, none has a label, and all point to Jira.
  - Every title already equals the issue key.
  - One client uses three Jira sites, and one project uses four key prefixes.

## Goal

- Pasting an issue link is enough to create the ticket: the app recognises the project, names the ticket after the issue, and picks or narrows down the release.
- One issue is tracked by at most one ticket.
- Everything stays local. The app never calls Jira or GitHub and stores no external credentials.

## Decision

- **One link per ticket.** A ticket has a single optional external link, with no label. It is shown as its host name.
- **Configuration on the project.** A project can declare:
  - a Jira site;
  - a list of Jira issue-key prefixes;
  - a GitHub repository.

  No two projects of the same user may claim the same site and prefix, or the same repository. Clients carry no tracker configuration.

- **Recognition.** A pasted link is recognised from its URL alone:
  - Jira issue links match by site and key prefix. The title becomes the issue key.
  - GitHub issue links match by repository. The title becomes `repo#number`.
- **Release.** When the project is recognised:
  - with exactly one active release, that release is selected;
  - with several, the choice is limited to that project's releases.

  When nothing matches, the ticket is created manually.

- **Manual title kept.** A title the user typed is never overwritten by recognition.
- **Normalised links.** Links are normalised before they are stored and compared, so different URL forms of the same issue are one link.
- **One ticket per link.** A link already used by another ticket of the same user, archived or not, is rejected, and the forms warn before submitting.
- **Changing the link.** Changing an existing ticket's link re-runs recognition. A link to another project moves the ticket to a release of that project, chosen the same way as at creation.

## Consequences

- Multiple links and link labels are no longer possible. This was unused in production.
- The tracker configuration has to be filled in per project. The migration prefills it from existing links.
- Uniqueness is enforced by the application, not by a database constraint, because tickets have no direct owner column. Concurrent identical submissions could in theory both pass.
- Only active projects hold a Jira or GitHub claim. Restoring an archived project is rejected if another active project now holds its claim.
- The title is the issue key, not the issue summary, since no tracker API is called.

## Implementation notes (non-binding)

- **Parsing and matching:** `shared/ticket-url-match.ts`. It handles Jira `/browse/KEY-n`, `/jira/browse/KEY-n` and `?selectedIssue=KEY-n`, and GitHub `/owner/repo/issues/n`.
- **Project fields:** `jira_domain`, `ticket_key_prefixes` (text array) and `github_repository` on `project`. Input parsing lives in `shared/project-link-settings.ts`.
- **Ticket link:** `ticket.external_url`. The `ticket_link` table and its endpoints were removed by migration `0013_ticket_external_url`. That migration aborts if existing data breaks any of these assumptions, and it prefills the project settings.
- **Server checks:** `uniqueTicketUrl` and `uniqueProjectLinkSettings` in `server/domain/tickets.ts`. The early-warning lookup is `GET /api/ticket-links/lookup`.
- **Link rules:** the title and release rules are `nextTicketTitle` and `linkReleaseChoice`. Recognition matches against active projects, and releases only narrow the candidates.
- **Client:** `useTicketLink` is shared by the create form and ticket detail.

## Alternatives considered

- **Jira site on the client, one prefix per project:** rejected. Production has one client on three Jira sites, and one project with four prefixes.
- **A separate mapping table (site and prefix → project):** more flexible, but it adds a managed entity with no current need.
- **Fetching the issue summary from Jira or GitHub:** rejected to keep the app free of external integrations and credentials. `PLAN.md` lists them as out of scope.
- **A database unique index on the link:** a global index would expose other users' links through conflicts. A per-user index needs an owner column on tickets. It is deferred until concurrency matters.

## Revisions

- 2026-12-03: Created with M52.
