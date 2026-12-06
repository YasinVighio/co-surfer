# ROADMAP.md: Co-Surfer

Phased build order. Each phase ends with a demoable outcome. Do not start a phase until the previous exit criteria are met. FSD IDs show what each phase delivers.

## Phase 0: Foundation
- Repo setup, TypeScript strict, Vite multi-entry build, lint.
- Manifest V3 skeleton loads; side panel opens.
- Typed message layer with zod (`src/shared/messages.ts`).
- Settings storage; model provider interface and key entry (FR-SET-01).
- Decide with the user: UI framework, parser libraries, initial model provider.

**Exit:** extension loads, panel opens, round-trip message and a model call work.

## Phase 1: Ask mode with tab and file context
- Page snapshot builder (FR-TAB-05).
- Context bar and chips; tab listing, picker, `@` mentions, active-tab auto-include (FR-TAB-01 to 06, 08 to 12, FR-COP-04, FR-COP-10).
- Denylist and incognito rules (FR-TAB-09, FR-SAF-06).
- Attachment upload (button, drag-drop, paste), local parsing in a worker, chunking, IndexedDB storage, chips, deletion (FR-FIL-01 to 07, 10 to 13).
- Chat with streaming, citations to tabs and files (FR-COP-01 to 03, 14; FR-TAB-11).
- Skills: `list_tabs`, `get_tab_context`, `read_tab`, `read_page`, `find_elements`, `extract_data`, `get_selection`, `list_attachments`, `read_attachment`, `search_attachment`, `get_table_rows`.

**Exit:** user can ask questions across chosen tabs and uploaded files and get cited answers.

## Phase 2: Agent mode, questions, and approvals
- Fixed action executor: click, type, select, scroll, submit, wait, navigate (FR-AGT-01 to 05, 10).
- Agent loop with verification, limits, and resumable state (FR-AGT-06 to 08).
- Risk classification and the central gate; allowances (FR-SAF-01 to 03, 09).
- Question asking: all question types, batching, budget, skip and cancel, badge notification, keyboard access (FR-ASK-01 to 12, 14, 15).
- Plan card, step timeline, previews with highlighting, Stop (FR-COP-05 to 08).
- `attach_file_to_input`, spreadsheet row iteration (FR-FIL-08, FR-AGT-09).

**Exit:** completes multi-step tasks (search, filter, fill a form from a CSV row) with plan, questions, previews, and approvals; Stop works.

## Phase 3: Explore mode
- `explore_site` with limits, rate limiting, robots handling, crawl-trap avoidance (FR-EXP-01 to 04, 08, 11).
- Site map builder and per-origin storage, view, refresh, export (FR-EXP-05 to 07, 12).
- `describe_capabilities`, `analyze_form`, gated-area questions (FR-EXP-06, 09).
- Logged-in-session notice (FR-EXP-13).

**Exit:** "what can I do on this site?" returns an accurate, saved, cited map with no side effects.

## Phase 4: MCP (remote)
- MCP client, Streamable HTTP and SSE, OAuth via `chrome.identity` (FR-MCP-01 to 04).
- Settings UI: servers, status, tool toggles, risk overrides (FR-MCP-05, 12).
- Merged registry, on-demand schemas, timeline entries (FR-MCP-06, 09, 13).
- Risk resolution and post-untrusted-read approval rule (FR-MCP-07, 08, 14).
- MCP resources as context; elicitation through question UI where supported (FR-MCP-10, FR-ASK-13).
- Error handling and reconnect (FR-MCP-11).

**Exit:** a task spans a page, a file, and an MCP tool (for example read a page and a PDF, save a summary note via MCP) with approvals.

## Phase 5: Copilot polish, memory, and recipes
- Slash commands, per-site instructions, history search (FR-COP-09, 11, 12).
- Remembered answers and site notes (FR-ASK-11, FR-MEM-01).
- Recipes: record, edit, run, export and import (FR-MEM-02 to 05).
- Optional suggestions (FR-COP-13); regenerate and edit-resend (FR-COP-15).
- Onboarding and privacy panel (FR-SET-03, 05).

**Exit:** a successful run becomes a reusable, editable recipe; users can manage notes and data.

## Phase 6: Hardening and release
- Iframe and shadow DOM coverage.
- Optional network observation (FR-EXP-10) behind the `debugger` permission.
- Full injection suite across pages, tabs, files, MCP; red-team pass.
- Performance and token-cost tuning; accessibility audit (NFR-01 to 09).
- Privacy policy, permission justifications, store listing.
- Verify on Chrome, Edge, Brave, Opera, Arc.

**Exit:** store-ready build; all FSD section 9 acceptance scenarios pass.

## Later ideas
- Local stdio MCP via companion app.
- Scheduled recipes.
- Team-shared recipes and admin controls.
- OCR for scanned documents.
- Cloud sync (opt-in).

## Open decisions (ask the user when reached)
- Decided (Phase 0): UI = Preact; attachments limited to `.txt` and `.md` in v1 (no PDF, DOCX, or spreadsheet parsers yet; revisit FR-FIL scope before Phase 1).
- Changed (Phase 2): the provider is now GitHub Copilot with GitHub sign-in and account-loaded models, because GitHub Models was retired on 2026-07-30. Settings is its own page and the UI follows an iOS-style design system.
- Decided (Phase 2): no Markdown rendering for now (FR-COP-14 deferred); assistant text is shown as plain text with clickable citations. Skipped for now because they depend on later phases or optional scope: spreadsheet row iteration (FR-AGT-09, needs CSV support), remembered answers (FR-ASK-11, Phase 5), notifications beyond the toolbar badge (needs the optional `notifications` permission).
- Bring-your-own-key vs hosted proxy (BYO for now).
- Primary launch audience.
