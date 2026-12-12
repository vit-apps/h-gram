---
description: Run the h-gram improvement workflow for a change request (ends at a preview build, never live)
argument-hint: <what to change, in your own words>
---

Run the saved Workflow `improve` with args `{ "request": "$ARGUMENTS" }`.

When it finishes:
1. Summarize for the user what changed, the decisions made (point to the new ADR in `design/decisions/`), and whether verification was green.
2. Give the preview link `https://vit-apps.github.io/h-gram/preview/` and the relevant items from `design/real-phone-checklist.md`.
3. Remind them that going live needs their explicit approval, and that `/promote` does it.

If the workflow reports it is not green, fix the remaining failures yourself (as the lead, on Opus) before offering the preview.
