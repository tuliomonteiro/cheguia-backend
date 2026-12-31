---
name: check-prod
description: Read-only check of the deployed Cheguia (Render API, frontend, database) — is it up, is the database alive and not about to expire, is the deployed code current, and is merged or finished work still not live. Use when asked for project status, "is it working?", after a merge, or before planning work.
---

# Check Production

Read-only. Never deploy, restart, edit env vars, touch the database allowlist or
change a plan from here: report, and let the user decide.

## Step 1 — From the outside

```bash
.claude/skills/check-prod/check.sh
```

A free instance sleeps, so the first request can take about a minute. That is a
cold start, not an outage. **`/api/health/` never touches the database**: it stays
200 with the database gone. The script's login probe is what proves the database is
alive (401 = alive, 5xx = not).

## Step 2 — From Render, when Render tools are connected

- Database: plan, status and **`expiresAt`**. A free Postgres expires 30 days after
  creation; Render then keeps it 14 days, recoverable only by upgrading, and deletes
  it. Lead the report with this if it is under 10 days away.
- Latest live deploy of `cheguia-api` and `cheguia-web`: compare each commit with
  `git rev-parse origin/main`. Auto-deploy is set to "commit", yet #26 merged on
  2026-11-30 went live on the frontend only on 2026-12-11, through a manual trigger.
  Do not assume that merged means live. A lag that only touches the other half of
  the repo is harmless; say which it is.
- Errors in the API's recent logs. Use a window of a day or two: longer queries time out.

Without Render tools, say that expiry and deployed commits were not checked.

## Step 3 — Content

The database is not updated by a deploy. If `kb/` changed since the last known
ingestion, production is serving the old text until someone runs
`ingest_documents --file ... --update` there. The database only accepts connections
from its allowlist, so if you cannot read it, report the document count as unknown.

## Step 4 — Report

Problems first, each with its deadline and the one action that fixes it. Then a
table: check | result | evidence. List branches with unmerged work from the script,
and what a user is missing because of each. Mark anything not checked as not checked.
