# SeatFlux — AI Conversation Archive & Attribution Audit

## 1. Archive Index

| Tool | Session / Scope | Phases | Commit Range | Export Status |
|---|---|---|---|---|
| **Gemini (Antigravity)** | Current & recent autonomous sessions | Phases 7–11 | `9ffc9bc–HEAD` | Active Antigravity session |
| **Gemini (Antigravity)** | Earlier backend/planning sessions | Phases 0–6 | `08fbb55–16961a3` | Pending manual export from Antigravity history |
| **OpenAI Codex** | Backend completion, concurrency & API contract | Phase 6 | `4092cf6–5fc744a` | Pending manual export from Codex |
| **ChatGPT** | Assessment analysis, planning, Git & deployment guidance | Phases 0–10 | `16fa8df`, `0fcea34`, `b9dddfc`, `39ca2bd` | Pending manual export from ChatGPT |

## 2. Git AI Attribution Audit (`main`)
- **Total commits inspected:** `332`
- **Explicit `Co-authored-by: Gemini`:** `98`
- **Explicit `Co-authored-by: Codex`:** `2` (`c5991d8`, `5fc744a`)
- **Explicit `Co-authored-by: ChatGPT`:** `4` (`16fa8df`, `0fcea34`, `b9dddfc`, `39ca2bd`)
- **Commits without AI trailer:** `124` (note: missing trailer does not imply independent implementation; some earlier commits may have been AI-assisted)

## 3. Manual Export Checklist (Before Final Submission)
- Export original ChatGPT conversations (`prompts/chatgpt/`).
- Export original Codex session (`prompts/codex/`).
- Export earlier Antigravity/Gemini transcripts (`prompts/gemini/`) with any local paths or secrets redacted.
