# ARCHITECTURE.md: Co-Surfer

## Overview

Co-Surfer is a Manifest V3 extension with five runtime contexts communicating through typed, zod-validated messages.

```
+------------------------+        +-------------------------------------+
|      Side panel        | <----> |           Service worker            |
| chat, plan, timeline,  |        | agent loop, model client, skill     |
| questions, approvals,  |        | router, risk gate, MCP client,      |
| tab picker, file tray  |        | context manager, storage            |
+------------------------+        +----+----------+----------+----------+
                                       |          |          |
                          +------------v--+  +----v-------+  +v-----------------+
                          | Content script|  | Parser     |  | Remote MCP       |
                          | snapshot, act |  | worker /   |  | servers (HTTP)   |
                          | per tab/frame |  | offscreen  |  +------------------+
                          +---------------+  | (files)    |
                                             +------------+
```

## Components

### Side panel
Chat thread, mode switcher, context bar (chips), plan card, step timeline, question and approval cards, tab picker, file tray, exploration progress, settings. Renders state from the service worker; holds no durable state.

### Service worker
- **Agent loop** and task state machine (`planning`, `running`, `waiting_for_user`, `paused`, `done`, `failed`, `stopped`).
- **Context manager**: maintains the set of context refs (tabs, files, selection, notes, MCP resources), enforces budgets, requests snapshots and chunks on demand.
- **Skill router**: dispatches to Chrome APIs (tabs), content script (page skills), parser (attachment skills), MCP client (external tools), or UI (questions).
- **Risk gate**: single choke point enforcing mode, risk level, allowances, denylist, cross-origin and post-untrusted-read rules.
- **Model client**: provider-agnostic `generate({ system, messages, tools })`.
- **MCP client**: transports, OAuth, tool registry, on-demand schema loading.
- **Storage access**: settings, tasks, site maps, recipes, notes, attachment metadata.

### Content script
Page snapshots (interactive elements with stable ids, headings, text summary, forms, frames), fixed action executor (click, type, select, scroll, submit, attach file), highlighting for previews. Never evals model code.

### Parser worker (attachments)
Runs as a Web Worker spawned by the side panel (`src/parsers/worker.ts`), so parsing never blocks the UI thread. It validates, decodes, and chunks the file (line-aware chunks of about 3000 characters with line numbers for citations) and returns the result; the panel hands it to the service worker, which re-validates, enforces limits, and stores it in IndexedDB. v1 supports `.txt` and `.md` only. An offscreen document is used if DOM-dependent parsers are added later.

### Offscreen document (optional)
Hosts long-lived connections or DOM-dependent parsing if the service worker cannot.

## Storage

| Data | Location |
| --- | --- |
| Settings, allowances, small flags, conversation history | `chrome.storage.local` |
| Short-lived tokens, transient state, included-tab chips and flags | `chrome.storage.session` |
| Attachments (blobs, parsed chunks), site maps, recipes, task history | IndexedDB |
| Secrets | Never in sync storage; tokens and keys only in local/session storage |

All stores support user deletion (granular and "clear all").

## Agent loop

Implemented by `TaskRunner` (`src/background/agent.ts`), which keeps no durable in-memory state. The conversation and a task record (status, step and failure counts, pending card, origins read) are saved to `chrome.storage.local` after every step.

1. **Observe**: the model receives a metadata list of included tabs and attached files (as untrusted data) and reads content on demand with skills.
2. **Decide**: goal, mode, tools for that mode, and constraints go to the model.
3. **Gate** (`src/background/gate.ts`): validate args, check mode, resolve the exact target through the skill's `preview`, classify risk, apply cross-origin and allowance rules, and require approval if needed.
4. **Act**: run the skill; actions go to the content-script executor, which re-resolves the target first.
5. **Verify**: wait for the page to settle, report whether it navigated and whether the page accepted typed text, and return a short result.
6. **Persist**: save history and task state.
7. Repeat until the model answers without a tool call, Stop, a limit, or cancel.

Waiting for the user never holds a promise. The runner saves the pending card, sets `waiting_for_user`, and returns; the answer arrives as a new message and the runner continues from the saved history (the next tool call to run is the first call of the last assistant message without a result). That is why a worker restart cannot lose a question or approval. A task found `running` on disk with no live loop is `interrupted`: the panel offers Continue or Stop, and an in-flight call is reported as interrupted rather than repeated.

## Context management

- **Context refs** are explicit: `tab`, `file`, `selection`, `note`, `mcp_resource`. Only included refs are read.
- **Budgets**: max tabs, max snapshot size per tab, max parsed-text per task. On overflow, summarize or ask the user which to keep.
- **Freshness**: tab snapshots carry a timestamp; refreshed on tab update or before acting. Cross-origin navigation flags the chip and forces a re-read.
- **Citations**: every chunk and snapshot carries a source label (tab title, file and page/row) so answers can cite.
- **Denylist and incognito**: enforced at inclusion time.

## Question and approval flow

1. The agent calls `ask_user` (or the gate requires approval).
2. Worker sets task to `waiting_for_user` and emits `question.asked` / `approval.required` with the card payload.
3. Panel renders the card; if the panel is closed, the toolbar badge and optional notification appear.
4. User answers, skips, or cancels; panel sends `question.answer` / `approval.respond`.
5. Worker validates, returns structured answer to the agent, resumes.
6. Rememberable answers are stored as site notes.

MCP elicitation requests (if supported by the SDK) enter at step 1 and are tagged with the server name.

## Page snapshot format

`url`, `title`, `timestamp`, `headings[]`, `textSummary` (bounded), `elements[]` (`id`, `role`, `label`, `type`, `state`, `visible`, `riskHint`), `forms[]` (`id`, `fields[]`, `submitElementId`), `frames[]` (nested), optional screenshot reference. Element ids are stable within a snapshot and re-resolved before action.

## Explore mode design

- Breadth-first within `maxPages`, `maxDepth`, same-origin limits; URL normalization and visit caps to avoid crawl traps.
- Follows links and opens non-submitting UI (menus, tabs, accordions). State-changing controls are recorded, never activated.
- Rate limited with jitter; robots rules respected by default.
- Output: versioned site map per origin (templates, navigation graph, forms, capabilities, gated areas, optional observed APIs); exportable as Markdown and JSON.
- Gated areas or ambiguity trigger a question.

## Recipes

Ordered steps (skill, parameterized args, expected outcome) from a successful run. No secrets or file contents; file inputs are parameters. Steps keep risk levels and approvals.

## Messaging

- Defined in `src/shared/messages.ts`; every payload has a zod schema.
- Panel and content script never talk directly; the worker mediates.
- Request/response over `chrome.runtime.sendMessage` (panel to worker); task events (`chat.delta`, `chat.step`, `chat.done`, `chat.error`, `task.question`, `task.status`) over a long-lived `chat` port, and `chat.send`, `chat.stop`, `task.answer`, `task.resume` from the panel on the same port. All connected panels receive events. If the last panel disconnects while a task is running, the task pauses as `interrupted`; a pending question stays pending.
- Worker to content script: `content.snapshot`, `content.selection`, `content.extract`, and the action protocol (`content.prepare`, `content.execute`, `content.clear`, `content.scroll`, `content.wait`), validated on both ends. Click and submit are deferred until after the reply is sent, so the result survives a navigation.
- Worker broadcasts `context.updated` on tab changes so chips refresh within 2 s (FR-TAB-12).
- Planned streamed events: `question.asked` for MCP elicitation and `task.done` summaries.

## Model integration

- Provider-agnostic interface with tool calling and optional image input (`src/background/model/provider.ts`).
- Token use: the model is re-sent the task history each step, so `background/prune.ts` keeps only the two most recent bulky tool results (page reads, searches) in full and replaces older ones with a one-line stub; stored history is unchanged and finished turns are already stubbed. Default snapshot budget is 16,000 characters. The agent prompt tells the model to prefer `find_elements` / `search_page_source` over repeated `read_page`.
- Token usage: each model call records prompt and completion tokens (as reported by the service via `stream_options.include_usage`, else estimated at four characters per token and marked so) in `chrome.storage.local` (`storage/usage.ts`: per-day, per-model totals for 60 days plus the last 50 calls; counts only, no content). Settings, Token usage shows today, 7 days, all time, a 14-day chart, per-model totals, and recent requests, with Copy and Reset.
- Developer tools: `background/devtools.ts` attaches `chrome.debugger` on demand (optional permission, user-enabled), buffers console and network events in memory per tab, and exposes `read_console`, `read_network`, and a real mouse move for `hover_element`. Page source search and element inspection (`content/search.ts`) use plain DOM APIs in the content script.
- Provider: **GitHub Copilot** (`api.githubcopilot.com`, OpenAI-compatible chat completions). GitHub Models was retired on 2026-07-30 and no longer works. The user signs in with GitHub (OAuth device flow using the user's own OAuth app Client ID, no secret) or pastes a fine-grained PAT; classic `ghp_` tokens are not supported by Copilot. The token lives only in `chrome.storage.local` inside the service worker, and the panel only sees `apiKeySet`, the login name, and the auth source.
- Models are loaded from the account (`GET /models`, cached 6 hours), never hard-coded. The user picks a default in Settings and can override it per message from the chat; Agent mode only offers tool-capable models.
- The Copilot chat API is not publicly documented for third-party apps (the official route is the Copilot SDK, which needs a local CLI). The client therefore sends a configurable `Copilot-Integration-Id` (Settings, Advanced) and retries once through the token exchange if the API rejects the token. Every model and sign-in request is recorded content-free in Settings, Diagnostics.
- Keys user-supplied and stored locally (or via a backend proxy if later chosen). Never bundled.
- System prompt establishes: mode restrictions, data-vs-instruction rule, question-asking rules, citation expectations.

## MCP integration

See `MCP.md`. Remote servers only in v1; tools merged into the registry; risk resolved per FSD FR-MCP-07; post-untrusted-read approval rule enforced by the gate.

## Suggested source layout

```
src/
  background/    worker entry, agent loop, gate, model client, context manager
  content/       snapshotter, action executor, highlighter
  sidepanel/     UI app
  offscreen/     optional long-lived tasks
  parsers/       attachment parsers (worker)
  skills/        one file per skill
  mcp/           client, transports, oauth, registry
  explore/       crawler, site map builder, risk classifier
  questions/     question types, budget, remembered answers
  storage/       settings, idb stores
  shared/        messages, types, constants
tests/           unit, fixtures (including injection fixtures), e2e
```

## Build

Vite multi-entry output to `dist/` (background and side panel as ES modules, parser worker as an asset). The content script is a separate self-contained IIFE build (`vite.content.config.ts`) because content scripts cannot be ES modules; `npm run build` runs both. The manifest is copied as-is. Chromium 114+ target; feature-detect `sidePanel`.

## Cross-browser

Chromium MV3 browsers (Chrome, Edge, Brave, Opera, Arc). Avoid Chrome-only APIs where alternatives exist.
