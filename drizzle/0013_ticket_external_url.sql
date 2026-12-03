ALTER TABLE "project" ADD COLUMN "jira_domain" text;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "ticket_key_prefixes" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "github_repository" text;--> statement-breakpoint
ALTER TABLE "ticket" ADD COLUMN "external_url" text;--> statement-breakpoint
-- Hand-written data step (M52): move the single ticket link onto the ticket,
-- canonicalise Jira links like shared/ticket-url-match.ts, and prefill project Jira settings.
CREATE TEMPORARY TABLE "m52_link" AS
SELECT
  l."ticket_id",
  c."user_id",
  r."project_id",
  lower(substring(l."url" from '^[A-Za-z][A-Za-z0-9+.-]*://([^/?#]+)')) AS "host",
  upper(
    substring(l."url" from '^[A-Za-z][A-Za-z0-9+.-]*://[^/?#]+[^?#]*/browse/([A-Za-z][A-Za-z0-9_]+-[0-9]+)/?(?:[?#]|$)')
  ) AS "jira_key",
  l."url"
FROM "ticket_link" l
JOIN "ticket" t ON t."id" = l."ticket_id"
JOIN "release" r ON r."id" = t."release_id"
JOIN "project" p ON p."id" = r."project_id"
JOIN "client" c ON c."id" = p."client_id";--> statement-breakpoint
ALTER TABLE "m52_link" ADD COLUMN "external_url" text;--> statement-breakpoint
UPDATE "m52_link" SET "external_url" = CASE
  WHEN "jira_key" IS NOT NULL THEN 'https://' || "host" || '/browse/' || "jira_key"
  ELSE "url"
END;--> statement-breakpoint
DO $$
DECLARE offender text;
BEGIN
  -- This SQL only canonicalises Jira /browse/ links; abort on forms shared/ticket-url-match.ts
  -- would rewrite differently (production has none of them).
  SELECT "url" INTO offender FROM "m52_link"
    WHERE "url" ~* '^https?://(www\.)?github\.com/[^/]+/[^/]+/issues/'
      OR ("jira_key" IS NULL AND "url" ~* 'selectedIssue=')
    LIMIT 1;
  IF offender IS NOT NULL THEN
    RAISE EXCEPTION 'M52 migration aborted: link % needs manual normalisation', offender;
  END IF;
  SELECT "ticket_id"::text INTO offender FROM "m52_link" GROUP BY "ticket_id" HAVING count(*) > 1 LIMIT 1;
  IF offender IS NOT NULL THEN
    RAISE EXCEPTION 'M52 migration aborted: ticket % has more than one ticket_link', offender;
  END IF;
  SELECT "project_id"::text INTO offender FROM "m52_link" WHERE "jira_key" IS NOT NULL
    GROUP BY "project_id" HAVING count(DISTINCT "host") > 1 LIMIT 1;
  IF offender IS NOT NULL THEN
    RAISE EXCEPTION 'M52 migration aborted: project % links to more than one Jira host', offender;
  END IF;
  SELECT "external_url" INTO offender FROM "m52_link"
    GROUP BY "user_id", "external_url" HAVING count(*) > 1 LIMIT 1;
  IF offender IS NOT NULL THEN
    RAISE EXCEPTION 'M52 migration aborted: link % belongs to more than one ticket', offender;
  END IF;
  SELECT m."jira_key" INTO offender FROM "m52_link" m
    JOIN "m52_link" o ON o."user_id" = m."user_id" AND o."host" = m."host"
      AND split_part(o."jira_key", '-', 1) = split_part(m."jira_key", '-', 1)
      AND o."project_id" <> m."project_id"
    LIMIT 1;
  IF offender IS NOT NULL THEN
    RAISE EXCEPTION 'M52 migration aborted: Jira prefix of % is used by more than one project', offender;
  END IF;
END $$;--> statement-breakpoint
UPDATE "ticket" t SET "external_url" = m."external_url" FROM "m52_link" m WHERE m."ticket_id" = t."id";--> statement-breakpoint
UPDATE "project" p SET
  "jira_domain" = j."host",
  "ticket_key_prefixes" = j."prefixes"
FROM (
  SELECT "project_id", min("host") AS "host",
    array_agg(DISTINCT split_part("jira_key", '-', 1) ORDER BY split_part("jira_key", '-', 1)) AS "prefixes"
  FROM "m52_link" WHERE "jira_key" IS NOT NULL GROUP BY "project_id"
) j
WHERE j."project_id" = p."id";--> statement-breakpoint
DROP TABLE "m52_link";--> statement-breakpoint
DROP TABLE "ticket_link" CASCADE;
