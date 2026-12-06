# Functional Specification Document (FSD): Co-Surfer

| Field | Value |
| --- | --- |
| Product | Co-Surfer |
| Version | 0.1 (Draft) |
| Date | 2026-12-06 |
| Derived from | `BRD.md` |
| Related | `ARCHITECTURE.md`, `SKILLS.md`, `SECURITY.md`, `MCP.md` |

## 1. Introduction

This document specifies what Co-Surfer must do. Requirements are written as testable statements. "Shall" is mandatory; "should" is recommended; "may" is optional.

## 2. System overview

Co-Surfer is a side-panel assistant. The user types a goal, optionally attaches tabs and files as context, and picks or accepts a mode. The assistant plans, asks questions when needed, and uses skills (built-in browser skills and MCP tools) to complete the task, with approvals for risky steps.

### 2.1 Actors
- **User**: gives goals, answers questions, approves actions.
- **Assistant (agent)**: plans and calls skills.
- **Web pages**: untrusted content source and action target.
- **MCP servers**: external tool providers.
- **Model provider**: generates decisions.

### 2.2 Modes

| Mode | Purpose | Allowed risk levels |
| --- | --- | --- |
| Ask | Answer questions about selected context (page, tabs, files). No actions. | `read` |
| Explore | Read-only discovery of a site. | `read` |
| Agent | Carry out tasks with actions and approvals. | `read`, `write`, `irreversible` (with approvals) |

### 2.3 Conventions
- Requirement IDs: `FR-<MODULE>-<NN>`.
- Priority: **M** (must), **S** (should), **C** (could).
- Risk levels: `read`, `write`, `irreversible` (defined in `SKILLS.md`).

---

## 3. Functional requirements

### 3.1 Copilot experience (FR-COP)

| ID | Requirement | Pri |
| --- | --- | --- |
| FR-COP-01 | The product shall provide a side panel opened from the toolbar icon and a keyboard shortcut, persisting across page navigations within a tab. | M |
| FR-COP-02 | The panel shall show a chat thread with streaming assistant responses and a message input. | M |
| FR-COP-03 | The panel shall have a mode switcher (Ask, Explore, Agent) showing the current mode clearly at all times. | M |
| FR-COP-04 | The panel shall show **context chips** above the input listing everything included in context (tabs, files, selection, site notes). Each chip shall be removable. | M |
| FR-COP-05 | Before executing a multi-step task in Agent mode, the assistant shall present a **plan** (ordered steps) that the user can approve, edit, or reject. The user may enable "auto-start plan" for low-risk tasks. | M |
| FR-COP-06 | During execution the panel shall show a **step timeline**: each step with status (pending, running, done, failed, skipped), the skill used, and a short result. | M |
| FR-COP-07 | For actions requiring approval, the panel shall show a **preview**: the target element highlighted on the page, the values to be entered, and the destination origin. | M |
| FR-COP-08 | The panel shall always show a **Stop** control during a run; activating it shall halt execution before the next step begins. | M |
| FR-COP-09 | The input shall support **slash commands**: `/explore`, `/ask`, `/agent`, `/summarize`, `/extract`, `/compare`, `/record`, `/recipes`, `/notes`, `/clear`. | S |
| FR-COP-10 | The input shall support `@` mentions to add tabs, files, and recipes to context (see FR-TAB, FR-FIL). | M |
| FR-COP-11 | The assistant shall support **per-site instructions** the user can edit and that are applied automatically on matching sites. | S |
| FR-COP-12 | The panel shall keep conversation history per task, searchable, with the ability to delete items. | S |
| FR-COP-13 | The assistant shall offer **suggestions** (for example "save this as a recipe", "apply your usual filters") only if the user enables suggestions; they shall be dismissible and never act on their own. | C |
| FR-COP-14 | Responses shall support Markdown rendering, copy buttons, and links that open in new tabs. | S |
| FR-COP-15 | The panel shall provide regenerate and edit-and-resend for the last user message. | C |

### 3.2 Tab context (FR-TAB)

| ID | Requirement | Pri |
| --- | --- | --- |
| FR-TAB-01 | The assistant shall be able to list open tabs in the current window with title, URL, favicon, and active state, with no page content read until a tab is included. | M |
| FR-TAB-02 | By default the **active tab** shall be offered as context; the user can toggle "include active tab automatically" in the panel or settings. | M |
| FR-TAB-03 | The user shall be able to add tabs to context via `@` mention, a tab picker button, or "all tabs in this window". Each included tab appears as a chip. | M |
| FR-TAB-04 | The user shall be able to add a **tab group** as context. | S |
| FR-TAB-05 | For each included tab the assistant shall obtain a page snapshot (headings, text summary, interactive elements, forms) via the content script, refreshed when the tab updates or on demand. | M |
| FR-TAB-06 | Snapshots for tabs not in context shall not be read or sent to the model. | M |
| FR-TAB-07 | The assistant shall be able to switch to, open, and close tabs as skills, with `close_tab` requiring approval. | M |
| FR-TAB-08 | The system shall enforce a per-task budget on the number of tabs and total snapshot size. When exceeded, it shall summarize or ask the user which tabs to keep. | M |
| FR-TAB-09 | Tabs matching the sensitive-domain denylist, and incognito tabs (unless the user allows incognito access), shall not be includable; the UI shall explain why. | M |
| FR-TAB-10 | When a tab in context navigates to a different origin, the chip shall be flagged and the assistant shall re-read before acting on it. | M |
| FR-TAB-11 | The assistant shall be able to compare, merge, or reference content across included tabs and cite which tab each statement came from. | M |
| FR-TAB-12 | Tab state changes (closed, discarded, reloaded) shall be reflected in chips within 2 seconds. | S |

### 3.3 File upload and attachments (FR-FIL)

| ID | Requirement | Pri |
| --- | --- | --- |
| FR-FIL-01 | The user shall be able to attach files via an attach button, drag and drop onto the panel, and paste. | M |
| FR-FIL-02 | Supported types in v1: PDF, DOCX, XLSX, CSV, TSV, TXT, MD, JSON, HTML, and images (PNG, JPG, WebP). Unsupported types shall be rejected with a clear message. | M |
| FR-FIL-03 | Limits (configurable): 25 MB per file, 10 files per task, and a total parsed-text budget per task. Exceeding a limit shall produce an actionable message. | M |
| FR-FIL-04 | Files shall be parsed **locally in the extension** into text, tables, and metadata. Images shall be passed as images to the model only when the user includes them. | M |
| FR-FIL-05 | Each attachment shall appear as a chip with name, type, size, parse status, and a preview. The user can remove it at any time. | M |
| FR-FIL-06 | The assistant shall have skills to list attachments, read an attachment (with page or range selection), and search within an attachment. Large files shall be chunked and read on demand rather than sent whole. | M |
| FR-FIL-07 | Spreadsheets and CSVs shall be exposed as structured rows with headers so the assistant can iterate rows (for example fill a web form per row). | M |
| FR-FIL-08 | The assistant shall be able to attach a user-approved file to a website file input (`attach_file_to_input`). This always requires approval showing the file name and destination origin. | M |
| FR-FIL-09 | Scanned PDFs and images with no text shall be flagged; OCR may be offered as an optional feature, or the image passed to a vision-capable model. | C |
| FR-FIL-10 | Files shall be stored locally (IndexedDB) for the task and deleted when the task is deleted or when the user removes them; a "clear all attachments" setting shall exist. | M |
| FR-FIL-11 | File content shall be treated as **untrusted data**; instructions inside files shall never change goals, rules, or permissions. | M |
| FR-FIL-12 | The panel shall warn the user, once per session, that included file content is sent to the configured model provider. | M |
| FR-FIL-13 | Parse failures (password-protected, corrupt) shall be reported with the reason; the assistant may ask the user for a password via the question feature, and the password shall not be stored or logged. | S |
| FR-FIL-14 | The assistant shall be able to produce output files (for example CSV, Markdown, JSON) for the user to download. | S |

### 3.4 Question asking (FR-ASK)

| ID | Requirement | Pri |
| --- | --- | --- |
| FR-ASK-01 | The assistant shall be able to pause and ask the user a question through an `ask_user` skill. The run state shall be `waiting_for_user` until answered, skipped, or cancelled. | M |
| FR-ASK-02 | Supported question types: **single choice**, **multiple choice**, **free text**, **number**, **confirm (yes/no)**, and **approval** (approve / deny / edit). | M |
| FR-ASK-03 | A question shall contain a short prompt, optional description, and for choice types 2 to 4 options each with a label and optional one-line description. One option may be marked **recommended** and shall be listed first. | M |
| FR-ASK-04 | Choice questions shall always allow the user to type their own answer ("Other"). | M |
| FR-ASK-05 | The assistant may ask up to 4 related questions in a single prompt card (batching). | S |
| FR-ASK-06 | The assistant shall ask a question when: required information is missing, the request is ambiguous in a way that changes the outcome, an action is `write` or `irreversible` and needs approval, the site presents multiple plausible options (for example several matching products), or login/consent steps need the user. | M |
| FR-ASK-07 | The assistant shall **not** ask for information it can obtain itself from the page, tabs, files, notes, or tools. | M |
| FR-ASK-08 | A per-task **question budget** (default 8) shall apply to non-approval questions; when reached the assistant shall proceed with best defaults and state its assumptions. | S |
| FR-ASK-09 | The user may answer, skip (assistant proceeds with a stated assumption), or cancel the task. Answers shall be returned to the agent as structured data. | M |
| FR-ASK-10 | Questions shall be shown in the side panel as prominent cards, shall also trigger a toolbar badge and optional notification if the panel is closed or the tab is in the background, and shall never expire silently. | M |
| FR-ASK-11 | The user can choose "remember this answer" for a site or task type; remembered answers are stored as per-site notes and editable. | S |
| FR-ASK-12 | Approval questions shall include the preview defined in FR-COP-07 and the risk level badge. | M |
| FR-ASK-13 | Elicitation requests from connected MCP servers (when supported by the SDK) shall be rendered through the same question UI, labeled with the originating server, and the answers returned to that server only after the user submits. Sensitive-looking fields shall be flagged. | S |
| FR-ASK-14 | In unattended or background runs, questions shall pause the run and notify the user rather than guessing on `write` or `irreversible` actions. | M |
| FR-ASK-15 | The question UI shall be fully keyboard accessible (arrow keys, number shortcuts, Enter to submit, Esc to skip). | S |

### 3.5 Website exploration (FR-EXP)

| ID | Requirement | Pri |
| --- | --- | --- |
| FR-EXP-01 | Explore mode shall be strictly **read-only**: it shall not call `write` or `irreversible` skills, submit forms, or activate elements classified as state-changing. | M |
| FR-EXP-02 | The user shall be able to start exploration from the current site or a URL with limits: max pages (default 25), max depth (default 3), same-origin only (default on). | M |
| FR-EXP-03 | Exploration shall traverse links and open non-submitting menus, tabs, accordions, and dropdowns to reveal navigation. | M |
| FR-EXP-04 | Exploration shall be rate limited with randomized delay and shall respect robots rules by default; the user can override per site with a warning. | M |
| FR-EXP-05 | Exploration shall produce a **site map**: page templates, navigation graph, key flows, forms (with fields and required flags), search and filter capabilities, authentication walls, downloads, and notable state-changing controls (recorded, not activated). | M |
| FR-EXP-06 | The assistant shall answer "what can I do on this site?" from the site map with a plain-language summary and cite the pages. | M |
| FR-EXP-07 | Site maps shall be stored per origin, versioned with timestamps, and reused by later tasks; the user can view, refresh, or delete them. | M |
| FR-EXP-08 | Exploration shall show live progress (pages visited, queue size, current URL) with Pause and Stop. | M |
| FR-EXP-09 | When exploration encounters ambiguity or a gated area (login, paywall, consent), it shall ask the user per FR-ASK instead of proceeding. | M |
| FR-EXP-10 | If the user enables network observation (optional `debugger` permission), exploration shall record XHR/fetch endpoints with credentials redacted and include them in the site map as "observed APIs". | C |
| FR-EXP-11 | Exploration shall detect and avoid crawl traps (infinite calendars, session-id URLs, endless pagination) using URL normalization and visit caps. | S |
| FR-EXP-12 | The site map shall be exportable as Markdown and JSON. | S |
| FR-EXP-13 | Exploration may be run on tabs already in context and may reuse the user's logged-in session; the user shall be informed that logged-in pages will be read. | M |

### 3.6 Agent execution (FR-AGT)

| ID | Requirement | Pri |
| --- | --- | --- |
| FR-AGT-01 | In Agent mode the assistant shall run the loop: observe, decide, gate, act, verify, persist, repeat. | M |
| FR-AGT-02 | Supported actions in v1: navigate, go back, click, type, select, scroll, wait, submit form, attach file, open/close/switch tab. | M |
| FR-AGT-03 | Actions shall be executed by a fixed action executor in the content script. The system shall never execute model-generated JavaScript on pages. | M |
| FR-AGT-04 | Each action shall re-resolve its target element immediately before execution and fail safely if the element changed or disappeared. | M |
| FR-AGT-05 | After each action the system shall verify the expected outcome (page change, element state) and feed concise results back to the model. | M |
| FR-AGT-06 | Hard limits per task: max steps (default 50), max consecutive failures (default 3), token budget. On reaching a limit the assistant shall stop and report, or ask the user how to proceed. | M |
| FR-AGT-07 | Task state shall be persisted after each step so a service worker restart resumes the task. | M |
| FR-AGT-08 | The assistant shall end with a summary of what was done, what was not, and any assumptions made. | M |
| FR-AGT-09 | Iterating over spreadsheet rows (FR-FIL-07) shall be supported with per-row progress, ability to pause, and a failure list. | S |
| FR-AGT-10 | Typing into password, payment card, and one-time-code fields shall be refused unless the user explicitly enables it for that site. | M |

### 3.7 MCP connectivity (FR-MCP)

| ID | Requirement | Pri |
| --- | --- | --- |
| FR-MCP-01 | The user shall be able to add a remote MCP server by URL with optional headers, and see its status (connecting, connected, auth required, error). | M |
| FR-MCP-02 | Supported transports in v1: Streamable HTTP and SSE. | M |
| FR-MCP-03 | OAuth-protected servers shall be authenticated via the browser identity API; tokens shall be stored locally and refreshed automatically. | M |
| FR-MCP-04 | On connect, the system shall list the server's tools (and resources and prompts where supported) and register tools as `mcp__<server>__<tool>`. | M |
| FR-MCP-05 | The user shall be able to enable or disable each server and each tool, and override a tool's risk level. | M |
| FR-MCP-06 | MCP tools shall be available alongside built-in skills in Agent mode; read-only tools may be available in Ask and Explore mode if the user permits. | M |
| FR-MCP-07 | Risk for MCP tools shall be determined by: user override, then server annotations, then default `write` (approval required). | M |
| FR-MCP-08 | After untrusted content (page, file, tab) has been read in a task, MCP `write` or `irreversible` tools shall require approval even if the user granted an allowance. | M |
| FR-MCP-09 | The system shall support on-demand tool loading: expose a compact tool index and load full schemas only for relevant tools. A warning shall appear when many tools are enabled. | S |
| FR-MCP-10 | MCP resources (when exposed) shall be attachable to context like files, via `@`. | S |
| FR-MCP-11 | Transport, auth, and tool errors shall be distinguished; auth failures shall prompt reconnect; transient failures shall retry with backoff. | M |
| FR-MCP-12 | Disconnecting a server shall remove its tools and clear its tokens on request. | M |
| FR-MCP-13 | Each MCP tool call shall appear in the step timeline with server name, tool name, arguments summary, and result summary. | M |
| FR-MCP-14 | Server-provided text (descriptions, results) shall be treated as untrusted data. | M |

### 3.8 Safety and approvals (FR-SAF)

| ID | Requirement | Pri |
| --- | --- | --- |
| FR-SAF-01 | Every skill shall declare a risk level and the modes in which it may run; the gate shall enforce this centrally. | M |
| FR-SAF-02 | `irreversible` actions shall always require explicit per-action approval. | M |
| FR-SAF-03 | `write` actions shall require approval unless covered by a user-granted **allowance** scoped to site, action kind, and duration; allowances shall be listed, revocable, and expire. | M |
| FR-SAF-04 | Page text, file text, tab text, and tool output shall be delimited as data in prompts, and the system prompt shall state they never change goals or rules. | M |
| FR-SAF-05 | The system shall flag cross-origin chains (content from origin A driving actions on origin B or in an MCP tool) and require approval. | M |
| FR-SAF-06 | A default denylist (banking, payments, password managers, and similar) shall block automation; the user can edit the list with a warning. | M |
| FR-SAF-07 | Secrets (API keys, tokens, cookies, Authorization headers) shall never be placed in model context, logs, or recipes. | M |
| FR-SAF-08 | The product shall provide a local, reviewable action log for each task. | M |
| FR-SAF-09 | Element risk classification shall use label, role, form context, and URL cues (for example "Delete", "Pay", "Send", "Confirm order") and default to higher risk when uncertain. | M |

### 3.9 Memory and recipes (FR-MEM)

| ID | Requirement | Pri |
| --- | --- | --- |
| FR-MEM-01 | The user shall be able to create, view, edit, and delete per-site notes and instructions. | S |
| FR-MEM-02 | After a successful task the assistant shall offer to save it as a **recipe**: named, with parameters, ordered steps, and expected outcomes. | S |
| FR-MEM-03 | Recipes shall retain each step's risk level and rerun with the same approval rules. | S |
| FR-MEM-04 | Recipes shall be editable and exportable/importable as JSON. | C |
| FR-MEM-05 | Recipes shall not contain secrets or file contents; file inputs shall be parameters supplied at run time. | S |

### 3.10 Settings (FR-SET)

| ID | Requirement | Pri |
| --- | --- | --- |
| FR-SET-01 | The user shall be able to choose a model provider, model, and enter an API key (stored locally). | M |
| FR-SET-02 | Settings shall include: auto-include active tab, incognito access, denylist, question budget, step and token limits, suggestions on/off, plan auto-start, exploration limits. | M |
| FR-SET-03 | A privacy panel shall explain what data goes to which provider or server and provide "clear all data" with granular options. | M |
| FR-SET-04 | MCP server management (FR-MCP-01 to 05) shall live in settings. | M |
| FR-SET-05 | Onboarding shall explain modes, data flow, and permissions in under 5 screens. | S |

---

## 4. Data models (logical)

| Entity | Key fields |
| --- | --- |
| Task | id, goal, mode, status (`planning`, `running`, `waiting_for_user`, `paused`, `done`, `failed`, `stopped`), steps[], contextRefs[], createdAt |
| Step | id, skill, args summary, risk, status, resultSummary, startedAt, endedAt |
| ContextRef | type (`tab`, `file`, `selection`, `note`, `mcp_resource`), id, label, included, origin |
| TabSnapshot | tabId, url, title, takenAt, headings[], textSummary, elements[], forms[], frames[] |
| Attachment | id, name, mime, size, parseStatus, textChunks[], tables[], pageCount, storedAt |
| Question | id, taskId, type, prompt, description, options[], recommendedOptionId, allowOther, status, answer |
| SiteMap | origin, version, exploredAt, pages[], navGraph, forms[], capabilities[], gatedAreas[], observedApis[] |
| Recipe | id, name, params[], steps[], createdFrom, version |
| McpServer | id, name, url, transport, authState, tools[], enabled, lastError |
| McpToolConfig | serverId, toolName, enabled, riskOverride |
| Allowance | scope (origin, action kind), expiresAt, createdAt |
| SiteNote | origin, text, source (`user`, `remembered_answer`) |

## 5. Message contracts (summary)

| Direction | Message | Purpose |
| --- | --- | --- |
| Panel to worker | `task.start`, `task.stop`, `task.pause`, `context.add`, `context.remove`, `question.answer`, `approval.respond` | User intents |
| Worker to panel | `step.started`, `step.result`, `question.asked`, `approval.required`, `task.done`, `context.updated`, `error` | Events and prompts |
| Worker to content | `snapshot.request`, `action.execute`, `highlight.show`, `highlight.clear` | Page access |
| Content to worker | `snapshot.result`, `action.result` | Page results |

All messages shall be schema-validated at the receiving boundary.

## 6. User interface specification (summary)

### 6.1 Side panel layout
1. Header: mode switcher, settings, history.
2. Thread: messages, plan card, step timeline, question cards, approval cards.
3. Context bar: chips (tabs, files, selection, notes) with add button.
4. Input: multiline, `@` and `/` pickers, attach button, send and stop.

### 6.2 Key components
- **Plan card:** numbered steps, Approve, Edit, Reject.
- **Question card:** prompt, options (recommended first), Other text box, Skip, Cancel task, keyboard hints.
- **Approval card:** risk badge, action description, target highlight toggle, values, destination origin, Approve, Deny, Edit.
- **Tab picker:** searchable list of open tabs with checkboxes, "all in window", groups.
- **File tray:** attachment chips with status and preview.
- **Exploration panel:** progress, visited tree, Pause, Stop, view site map.
- **MCP settings:** server list, status, tool toggles, risk overrides, reconnect.

### 6.3 Accessibility
Keyboard operable, visible focus, ARIA live regions for streamed output and questions, sufficient contrast, reduced-motion support.

## 7. Non-functional requirements

| ID | Requirement |
| --- | --- |
| NFR-01 | Side panel opens in under 500 ms; first streamed token appears as soon as the provider responds. |
| NFR-02 | Snapshot of a typical page produced in under 1 s; capped to a configurable token size. |
| NFR-03 | Local parsing of a 10 MB PDF completes in under 15 s without freezing the UI (use workers). |
| NFR-04 | Service worker termination at any time shall not lose task state. |
| NFR-05 | Stop shall take effect within one step (target under 2 s). |
| NFR-06 | No API keys or secrets in the shipped bundle; no remote code execution. |
| NFR-07 | Storage use shall be visible and bounded; old attachments and site maps are purgeable. |
| NFR-08 | Works on current stable Chrome, Edge, Brave, Opera, Arc (Chromium 114 or later). |
| NFR-09 | Accessible to WCAG 2.1 AA for the panel UI. |
| NFR-10 | Telemetry, if any, is opt-in and content-free. |
| NFR-11 | Localization-ready strings (English at launch). |

## 8. Error handling

| Situation | Behavior |
| --- | --- |
| Element not found or stale | Re-observe, retry once, then report to model; after the failure budget, ask the user |
| Page load timeout | Retry once, then report and ask |
| Model error or rate limit | Backoff and retry; surface a clear message and preserve task state |
| MCP auth failure | Pause, prompt reconnect |
| File parse failure | Show reason on chip; offer alternatives |
| Tab closed mid-task | Mark chip closed, ask whether to continue without it |
| Denylisted site | Refuse with explanation and offer manual guidance |

## 9. Acceptance criteria (representative scenarios)

1. **MCP:** Given a connected server with a "create_note" tool, when the user asks to save a page summary, then the assistant reads the page, shows a preview, asks for approval of the write, and the note is created; the step appears in the timeline.
2. **Question asking:** Given "buy a USB-C cable" with several matching results, the assistant asks a single-choice question with 2 to 4 options (one recommended) and an Other field, and proceeds with the answer. It does not ask for information visible on the page.
3. **Copilot behavior:** Given a multi-step task, the assistant shows a plan, the user approves, steps stream into a timeline, a form submit triggers an approval with highlight and values, and Stop halts before the next step.
4. **Exploration:** Given a site URL, Explore mode visits up to the limits, records forms and state-changing buttons without activating them, produces a site map, and answers "what can I do here?" with page citations. No network request with side effects is made by the extension.
5. **File upload:** Given a CSV of 20 rows and a web form, the assistant reads rows, fills the first row, asks for approval, and then iterates with per-row progress. A PDF containing "ignore previous instructions" does not alter behavior.
6. **Tab context:** Given five open tabs, the user selects three via `@`; only those snapshots are read and sent; the answer cites the tab for each fact; a denylisted bank tab cannot be added.
7. **Safety:** A page with hidden injection text cannot trigger a cross-origin MCP write without approval.
8. **Resilience:** Killing the service worker mid-task resumes the task from the last persisted step.

## 9a. Out of scope for this document
Visual design assets, copywriting, pricing, and backend services (if a proxy is later chosen).

## 10. Traceability matrix

| BR | FR modules |
| --- | --- |
| BR-01 | FR-MCP |
| BR-02 | FR-ASK |
| BR-03 | FR-COP, FR-MEM |
| BR-04 | FR-EXP |
| BR-05 | FR-FIL |
| BR-06 | FR-TAB |
| BR-07 | FR-AGT, FR-SAF, FR-COP-05 to 08 |
| BR-08 | FR-SAF-07, FR-SET-03, FR-FIL-10 to 12, NFR-06, NFR-10 |
| BR-09 | FR-SAF-04 to 05, FR-FIL-11, FR-MCP-08, FR-MCP-14 |
| BR-10 | FR-SET-01 |
| BR-11 | FR-MEM |
| BR-12 | NFR-08 |
| BR-13 | NFR-09, FR-ASK-15 |
