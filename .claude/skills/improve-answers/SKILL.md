---
name: improve-answers
description: Make Cheguia's answers measurably better — take real questions that got a wrong, unsourced, or unhelpful answer, record them as permanent eval cases, diagnose why, fix the right layer, and prove the gain before/after. Use when the user says an answer was bad, asks to improve quality or retrieval, wants to know what content is missing, or after ingesting documents.
---

# Improve Answers

Each run leaves behind a new permanent case in `cases.json`, so a fixed failure
cannot come back unnoticed. That file is the product's memory of what went wrong.

## Step 1 — Collect failures

Use whichever sources exist, most trustworthy first:

1. A question the user pasted or complained about.
2. Thumbs-down ratings, if `chat.MessageFeedback` exists in this checkout
   (`grep -n MessageFeedback chat/models.py`).
3. Answers that went out without a source:

   ```python
   # manage.py shell, on a database the user has said you may read
   from chat.models import Message
   for a in Message.objects.filter(role='assistant', sources=[]).select_related('session')[:50]:
       q = a.session.messages.filter(role='user', created_at__lt=a.created_at).last()
       print(q.content[:120] if q else '-')
   ```

This repository is **public** and people type passport numbers, incomes and names
into the chat. Never commit a real message verbatim: rewrite it as a generic
question with the same wording style, and drop anything personal.

## Step 2 — Record the case first, then measure

Append to `.claude/skills/improve-answers/cases.json`. Same format as
`eval_retrieval --file`, plus an optional `note`:

```json
{"query": "preciso traduzir meus documentos?", "language": "pt",
 "expected_titles": ["<exact Document title>"], "note": "why it is here"}
```

- Keep the way people really type: short, first person, no accents, typos.
- `expected_titles` lists every document that correctly answers it. Read the
  document to decide; do not copy whatever ranked first.
- `[]` means nothing in the knowledge base should answer it yet.

```bash
LOG_LEVEL=WARNING python manage.py shell < .claude/skills/improve-answers/probe.py   # cases.json
CASES=bundled LOG_LEVEL=WARNING python manage.py shell < .claude/skills/improve-answers/probe.py   # eval_retrieval's fixture
```

Save the output: it is the "before". Embedding a question costs a fraction of a cent.

**Trust `delivered`, not `hit@5`.** `eval_retrieval`'s hit@1 and hit@5 ignore
`RELEVANCE_THRESHOLD`, so they count documents that production discards. On
2026-12-28 the bundled fixture scored hit@5 20/24 while only 14/24 questions
would actually have received an expected document.

## Step 3 — Diagnose: the probe's verdict picks the layer

| Verdict | Meaning | Fix |
|---|---|---|
| `TOO FAR` | Right document found, beyond the threshold | Rewrite the document's opening with the questions people ask (`ingest-kb` step 2). Same title, `--update` |
| `WRONG DOC` | Another document wins | Make the two documents' titles and openings distinct, or merge duplicates |
| `CUT` | Within the threshold, but the 4000-char context budget ran out first | Shorten the documents ranked above it |
| `MISSING` | An expected title is not in the database | Not ingested here, or retitled: check before writing anything |
| `FALSE SOURCE` | Unrelated document cited for an uncovered topic | Write the missing document (`ingest-kb`) |
| `DELIVERED` but the answer is still bad | Retrieval is fine | `BASE_SYSTEM_PROMPT` in `ai/service.py`, or the document's facts are wrong |

Follow-up questions ("e quanto custa?") fail for a different reason: `_try_rag`
embeds only the latest message, never the history. No document edit fixes that.
It needs a code change in `ai/service.py`; propose it, do not work around it.

Raising `RELEVANCE_THRESHOLD` or `TOP_K` is the user's decision (CLAUDE.md §6).
Bring them the before/after for both files, including `FALSE SOURCE` counts. A looser
bound is not a free win: on 2026-12-28 the uncovered driver's-licence question sat at
0.38-0.41, closer than several questions the knowledge base does answer (0.43-0.56).

## Step 4 — Fix one layer, then measure again

Re-run both commands from Step 2. Keep the change only if the target case is now
delivered **and** no other case got worse. Otherwise revert it and say so.

If the fix touched `ai/service.py`, also ask the real model the failing question in
Portuguese and in Spanish, and read both replies: right language, no invented fee
or deadline, source cited.

## Step 5 — Report and record

Report `delivered` before → after for both files, per-case changes, and what is
still failing. If the numbers moved, update the baseline in ROADMAP §3.3 in the
same PR. Then run the `learn` skill if the failure taught something general.

Changing a document in git does not change production. Say explicitly that the
deployed database still needs `ingest_documents --file ... --update`.
