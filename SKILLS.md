# SKILLS.md

Catalog of skills (tools) available to the Co-Surfer agent. A **skill** is one capability the model can call. MCP tools from connected servers are merged in at runtime (see `docs/MCP.md`).

## Skill definition format

Every skill defines:

- **name**: `verb_noun` snake_case
- **description**: written for the model; what it does and when to use it
- **input schema**: zod
- **risk level**: `read`, `write`, or `irreversible` (the static floor)
- **modes**: which of Ask, Explore, Agent may call it
- **output**: short, structured, size-bounded
- **preview** (optional, action skills): resolves the exact target and returns the *dynamic* risk of this call plus what the approval card shows (action, target, values, origin). The gate uses `max(static risk, preview risk)`. Preview changes nothing on the page apart from highlighting the target.
- **resume** (optional, skills that ask the user): the handler returns a suspend request (`ask_user`, `present_plan`); when the user answers, `resume` turns the answer into the result.

All skill output is wrapped as untrusted data, except answers from the user's own panel interaction (`kind: 'user'`).

## Risk levels

| Level | Meaning | Approval |
| --- | --- | --- |
| `read` | Observes only | Not required |
| `write` | Reversible state change (type in field, apply filter, add to cart) | Required unless a scoped allowance exists |
| `irreversible` | Cannot be undone (submit order, send, delete, post, close tab with unsaved data) | Always, per action |

## Mode availability

| Mode | Allowed risk levels |
| --- | --- |
| Ask | `read` on included context only |
| Explore | `read` on the explored site |
| Agent | `read`, `write`, `irreversible` (with approvals) |

---

## Tab skills (FSD: FR-TAB)

### `list_tabs`
List open tabs in the current window: id, title, URL, active flag, group. Reads no page content.
- Risk: `read` | Modes: all

### `get_tab_context`
Return the current set of tabs included in context with snapshot age and flags (navigated, closed, denylisted).
- Risk: `read` | Modes: all

### `read_tab`
Get a snapshot of an **included** tab. Fails with an explanatory error for tabs not in context.
- Input: `tabId`
- Risk: `read` | Modes: all
- Notes: always reads fresh (no snapshot cache); the denylist and incognito rules are re-checked on every read. Total snapshot size is capped by the `snapshotMaxChars` setting.

### `suggest_tabs`
Propose tabs relevant to the goal for the user to include (shows picker; does not read them).
- Input: `reason`
- Risk: `read` | Modes: Ask, Agent

### `switch_tab` / `open_tab`
`switch_tab` brings an existing tab to the front. `open_tab` opens a URL in a new background tab and adds it to the context (subject to the tab budget).
- Input: `tabId` / `url`
- Risk: `read` (`open_tab` is `write` when the site was not named by the user) | Modes: Agent
- Notes: URLs are http(s) only and checked against the denylist.

### `close_tab`
Close a tab by id. The approval card shows the tab title and site.
- Input: `tabId`
- Risk: `irreversible` | Modes: Agent

## File and attachment skills (FSD: FR-FIL)

### `list_attachments`
List attachments with id, name, type, size, and line count.
- Risk: `read` | Modes: all

### `read_attachment`
Read part of an attachment by line range (default from line 1). Output is capped; a continuation line is reported when truncated. Cite as `[file <name>:L<from>-<to>]`.
- Input: `attachmentId`, `startLine?`, `endLine?`
- Risk: `read` | Modes: all
- Notes: v1 attachments are `.txt` and `.md` only, so there are no page or sheet ranges yet.

### `search_attachment`
Search within an attachment (case-insensitive) and return matching lines with line numbers.
- Input: `attachmentId`, `query`
- Risk: `read` | Modes: all

### `get_table_rows`
Return structured rows (header-keyed) from a spreadsheet or CSV for iteration.
- Input: `attachmentId`, `sheet?`, `offset`, `limit`
- Risk: `read` | Modes: Ask, Agent
- Status: **not implemented**. Attachments are limited to `.txt` and `.md` for now; this skill lands with spreadsheet support (FR-FIL-07).

### `attach_file_to_input`
Attach an uploaded `.txt` or `.md` file to a website file input. Approval shows file name and destination origin, every time; an allowance never covers it. Fails if the input's `accept` list excludes the file type.
- Input: `attachmentId`, `elementId`, `tabId?`
- Risk: `write` (always requires approval) | Modes: Agent

### `create_output_file`
Create a downloadable file (CSV, Markdown, JSON, TXT) from data in the task.
- Input: `filename`, `format`, `content`
- Risk: `read` | Modes: Ask, Agent

## Page understanding skills

### `read_page`
Simplified snapshot of the active (or specified included) tab: title, URL, headings, visible text (open dialogs first), and numbered interactive elements. Each element shows its role and label, its region (header, nav, main, dialog, ...), the item or card it belongs to (`near`), a hint for icon-only controls, and flags such as `hidden`, `below-fold`, `collapsed`. Plain divs and icons with a pointer cursor are detected as `clickable`. Visible elements are listed before hidden ones, and the element list has its own share of the size budget so a busy page cannot push controls out.
- Risk: `read` | Modes: all
- Notes: size-capped (default 16,000 characters per tab); hidden and off-screen elements flagged.

### `take_screenshot`
Capture the visible viewport for visual grounding.
- Risk: `read` | Modes: all

### `find_elements`
Search the page for controls by words. Matches the control's label, the item or card it belongs to ("near"), its region, and hints such as `cart`; own-label matches rank higher. Hidden controls are included and marked so the agent knows what to open first.
- Input: `query`, `role?`, `tabId?` (default: the active included tab), `includeHidden?`
- Risk: `read` | Modes: all

### `search_page_source`
Search the page's underlying DOM source for a word or phrase: hidden nodes, attribute values (`aria-label`, `id`, `class`, `data-*`), inline scripts and JSON, open shadow roots, same-origin iframes. Plain DOM APIs only (no libraries, no page script execution). Matches that belong to a control carry an id usable with `click_element` or `inspect_element`. `find_elements` falls back to this automatically when the visible controls have no match.
- Input: `query`, `tabId?`
- Risk: `read` | Modes: all

### `inspect_element`
DevTools-style facts about one element id: markup, size, key styles, whether and why it is hidden, whether something covers it, and the controls that open it (`aria-controls`, `data-target`, `href="#id"`).
- Input: `elementId`, `tabId?`
- Risk: `read` | Modes: all

### `read_console`
Recent console messages and uncaught errors of a tab, through the browser's debugger. Needs Settings, Agent, "Developer tools access". Capture starts on first use.
- Input: `level?` (`all`, `warning`, `error`), `tabId?`
- Risk: `read` | Modes: all

### `read_network`
Recent network requests of a tab: method, URL path (query values removed), status, failures. No headers or bodies. Needs "Developer tools access".
- Input: `failedOnly?`, `filter?`, `tabId?`
- Risk: `read` | Modes: all

### `extract_data`
Extract structured data from the page: tables (headers and rows) and lists of three or more items. Returns raw structures; the model shapes them to the user's request.
- Input: `tabId?` (default: the active included tab)
- Risk: `read` | Modes: all

### `get_selection`
Return the user's current text selection.
- Risk: `read` | Modes: all

## Navigation skills

### `navigate_to`
Open a URL in an included tab (default: the active tab) and wait for load. Blocks denylisted domains; only http(s).
- Input: `url`, `tabId?`
- Risk: `read` for the same site or a site the user named in their messages, otherwise `write` | Modes: Agent

### `go_back`
- Input: `tabId?`
- Risk: `read` | Modes: Agent

### `wait_for`
Wait for text to appear (up to 10 s) or pause for some milliseconds.
- Input: `text?`, `ms?`, `tabId?`
- Risk: `read` | Modes: Agent

### `scroll_page`
Scroll up, down, to the top or bottom, or scroll an element into view.
- Input: `direction?`, `elementId?`, `tabId?`
- Risk: `read` | Modes: Agent

## Exploration skills (FSD: FR-EXP)

### `explore_site`
Breadth-first read-only traversal producing a site map: page templates, navigation graph, forms, search and filters, auth walls, downloads, state-changing controls (recorded, not activated).
- Input: `startUrl`, `maxPages` (25), `maxDepth` (3), `sameOriginOnly` (true)
- Risk: `read` | Modes: Explore, Agent
- Rules: follows links and opens non-submitting menus only; rate limited with jitter; respects robots by default; avoids crawl traps; asks the user at gated areas or ambiguity.

### `describe_capabilities`
Plain-language summary of what can be done on a site from its site map, with page citations.
- Risk: `read` | Modes: all

### `analyze_form`
Describe a form's fields, required flags, validation, wizard steps, and what submitting would do.
- Input: `formId`
- Risk: `read` | Modes: Explore, Agent

### `get_site_map` / `refresh_site_map`
Load or rebuild the stored site map for an origin.
- Risk: `read` | Modes: all

### `observe_network`
Record XHR/fetch endpoints during exploration (optional `debugger` permission). Credentials redacted.
- Risk: `read` | Modes: Explore

### `classify_element_risk`
Internal, not a model-callable skill: implemented as `classifyElement` in `src/shared/risk.ts` and applied by each action skill's `preview`. Defaults to higher risk when uncertain.

## Action skills (FSD: FR-AGT)

Actions run through a **fixed executor in the content script**; no model-generated code ever runs on a page. Targets are element and form ids from the latest `read_page` or `find_elements`. Each action re-resolves its target immediately before acting and fails safely, asking for a re-read, if the element changed, disappeared, or is hidden or disabled. After an action the worker waits for the page to settle and reports whether it navigated.

Risk is classified per call from the element's label, role, form method and purpose, and link path (`src/shared/risk.ts`), defaulting to the higher level when unsure: destructive or payment cues (delete, pay, send, post, confirm order, sign out) are `irreversible`; plain links and UI toggles are `read`; typing, selecting, ticking, and most buttons are `write`; a POST form is `irreversible` unless its purpose is clearly reversible (sign in, save, search).

### `click_element`
Click by id. Highlights the target on the page while approval is pending.
- Input: `elementId`, `tabId?`
- Risk: from the classifier | Modes: Agent

### `hover_element`
Move the mouse over a visible element (mouseover, mouseenter, mousemove, plus its ancestors) to open hover menus or reveal buttons on a card. With "Developer tools access" on, the real mouse is moved through the debugger, which also opens pure-CSS `:hover` menus. Without it, simulated events cannot trigger CSS `:hover`; if nothing appears, click the control that opens the menu instead.
- Input: `elementId`, `tabId?`
- Risk: `read` | Modes: Agent

### `type_text`
Type into a text field by id, replacing its content. Refuses password, payment card, and one-time-code fields unless the site is in the user's "sensitive field sites" setting. The approval card lets the user edit the value.
- Input: `elementId`, `text`, `tabId?`
- Risk: `write` | Modes: Agent

### `select_option`
Choose a dropdown option by label or value. The approval card lets the user edit the option.
- Input: `elementId`, `option`, `tabId?`
- Risk: `write` | Modes: Agent

### `submit_form`
Submit a form by id (validated first; missing or invalid fields are reported). The page change is reported.
- Input: `formId`, `tabId?`
- Risk: `write` or `irreversible` from the classifier | Modes: Agent

## Question and control skills (FSD: FR-ASK)

### `ask_user`
Pause and ask the user one to four questions in a single card. The run state becomes `waiting_for_user`, the toolbar badge shows `1`, and the card survives panel reloads and worker restarts.
- Input: `questions[]` where each has `id`, `type` (`single_choice`, `multi_choice`, `text`, `number`, `confirm`), `prompt`, `description?`, `options[]` (2 to 4, each with `label`, `description?`, `recommended?`), `allowOther?` (always on for choice questions)
- Output: structured answers as JSON, or a skipped notice; cancelling ends the task
- Risk: `read` | Modes: all
- Rules:
  - Ask only if the answer cannot be obtained from page, tabs, files, or tools.
  - The recommended option is shown first.
  - Past the per-task question budget (default 8) the skill returns an error telling the model to proceed with stated assumptions. Approvals are separate and never budgeted.
  - Keyboard: Enter submits, Esc skips, 1 to 4 choose.
- Approvals (the gate, not a skill) use the same card mechanism with a risk badge, the action, target, values, and destination origin.

### `present_plan`
Show an ordered plan for approval, editing, or rejection before multi-step execution. With "auto-start plans" on, the card is skipped when every step is `read`.
- Input: `steps[]` (each with `intent`, `risk?`)
- Risk: `read` | Modes: Agent

The agent ends with a plain-text summary (what was done, what was not, assumptions) rather than a `done` skill.

## Memory and recipe skills (FSD: FR-MEM)

### `save_site_note` / `recall_site_notes`
Store or load per-site rules and remembered answers (local storage only; user can view, edit, delete).
- Risk: `read` | Modes: Agent (save), all (recall)

### `record_recipe`
Convert a completed run into a named, parameterized recipe. Excludes secrets and file contents; file inputs become parameters.
- Risk: `read` | Modes: Agent

### `run_recipe`
Execute a recipe with parameters. Each step keeps its risk level and approval rules.
- Risk: highest among steps | Modes: Agent

## MCP skills (FSD: FR-MCP)

Tools from connected servers register as `mcp__<server>__<tool>`. Risk resolution order:
1. User override in settings
2. Server tool annotations (read-only or destructive hints)
3. Default `write` (approval required)

After untrusted content has been read in the task, MCP `write` and `irreversible` tools require approval even with an allowance. Server-provided text is untrusted data. Server elicitation requests (when supported) are shown through the `ask_user` UI.

### `list_mcp_tools`
Compact index of enabled MCP tools; full schemas load on demand.
- Risk: `read` | Modes: all

## Adding a new skill

1. Create `src/skills/<verb_noun>.ts` with schema, risk, modes, description, and handler.
2. Register it in `src/skills/index.ts`.
3. Document it here and link the FSD requirement ID.
4. If it needs a new permission, document it in `docs/SECURITY.md`.
