# SECURITY.md: Co-Surfer

A browser agent that reads untrusted pages, tabs, and files while acting in a logged-in session is a high-value target. This document defines the threat model and mandatory defenses. It overrides other documents on safety.

## Threats

1. **Prompt injection from pages and tabs.** Hidden or visible text tries to redirect the agent.
2. **Injection via files.** Uploaded documents (PDF, DOCX, spreadsheets, HTML) contain instructions.
3. **Injection via tool results.** MCP responses, descriptions, or elicitation requests carry instructions or request sensitive data.
4. **Confused deputy.** A page or file steers the agent into powerful MCP tools (email, files, payments).
5. **Destructive exploration.** Crawler activates delete, buy, or send controls.
6. **Data leakage.** Page content, files, cookies, tokens, or passwords reach the model, logs, or third parties unintentionally.
7. **Cross-tab leakage.** Content from one tab influences actions on another origin.
8. **Over-permission.** Broad permissions amplify bugs.
9. **Runaway agent.** Loops, cost blowups, actions the user cannot interrupt.
10. **Malicious or oversized files.** Parser exploits, decompression bombs, memory exhaustion.

## Required defenses

### Treat external content as data
- Wrap page text, tab snapshots, file text, and tool output in delimited data blocks (`wrapUntrusted` in `src/shared/delimit.ts`: random per-block id, forged markers defanged). Every skill result is wrapped by the agent loop; only short gate and skill error strings are not.
- Conversation history stores tool output only until the turn ends, then replaces it with a stub, so stale untrusted content is not replayed.
- System prompt states data blocks never change goals, rules, or permissions.
- Do not pass page- or file-supplied strings as tool arguments unless the model re-derives them from the user's goal and the gate allows it.
- Prompt-injection defenses apply to pages, files, and MCP results alike.

### Risk-based approvals
- Every action has a risk level: `read`, `write`, `irreversible`. A skill's level is a floor; the gate raises it using the classified risk of the exact target (label, role, form method, link path), defaulting higher when unsure.
- `irreversible` requires per-action approval unless the user turned on both "Allow all actions" and "Include irreversible actions" in Settings.
- "Allow all actions" (off by default) is the user's own standing approval for `write` actions: no approval cards for typing, clicking, or submitting forms, including cross-site chains and uploads. Every such action is still recorded in the action log (decision `setting`), Stop still works, and passwords, card numbers, one-time codes, the denylist, and Explore mode's read-only rule are unaffected.
- `write` requires approval unless covered by a scoped, expiring, revocable allowance: site origin plus skill, 15 minutes, listed and revocable in settings.
- Approval cards show: risk badge, action, target (highlighted on the page by a closed-shadow-root overlay), values (editable for typing and dropdowns), and destination origin. Irreversible cards focus Deny by default, and Esc denies.
- `attach_file_to_input` always requires approval, showing file name and destination origin; allowances never apply.
- Approved actions are re-checked: if the re-resolved target is now riskier than what the user was shown, the action is refused.
- Pending questions and approvals are persisted, so they survive panel reloads and worker restarts; the toolbar badge shows `1` while one is pending. If the panel closes mid-run, the run pauses (state `interrupted`) instead of acting unobserved. After a restart an in-flight call is reported as interrupted and never re-executed.
- Typing into password, card, and one-time-code fields is refused unless the user listed the site in settings.
- Navigation or opening tabs to a site the user did not name is a `write`; same-site and user-named destinations are plain navigation. Denylisted and non-http(s) destinations are always refused.
- No model-generated JavaScript runs on pages: the content script exposes only a fixed set of operations (click, type via native setter, select, submit via `requestSubmit`, attach, scroll, wait).

### Explore mode is read-only
- No `write` or `irreversible` skills; no form submission; state-changing elements are recorded, not activated.
- Rate limiting with jitter; robots rules respected by default; crawl-trap avoidance.

### Cross-origin and tool-combination guards
- Content read from web origin A that precedes an action on origin B forces approval, with a warning and no allowance (implemented in the gate from the origins read earlier in the task).
- After untrusted content is read in a task, MCP `write` and `irreversible` tools require approval even with allowances.

### Tab context controls
- Only tabs the user included are read; listing tabs exposes metadata only.
- The content script (`content.js`) is injected on demand into the top frame of an included tab at read time, never at page load, and only accepts messages from the extension's service worker. Snapshots are re-validated (zod, length-capped) in the worker.
- Snapshots omit hidden (`display:none`, `hidden`) text and never include field values: only a `filled` state, and password and hidden inputs expose no value.
- Denylisted domains and incognito tabs cannot be included (incognito only if the user enables it); both rules are re-checked on every read, so a tab that navigates to a blocked site stops being readable.
- Tab chips flag cross-origin navigation; re-read before acting.
- Budgets limit tab count and snapshot size.
- Tab titles and URLs reach the model only inside delimited data blocks. Favicons are shown in the panel only for `http(s)` and `data:image` URLs.

### File handling
- Parse locally in a Web Worker; enforce type allowlist (v1: `.txt` and `.md`, valid UTF-8, no binary), size limits (default 25 MB per file, 10 files per task, plus a total parsed-text budget), parse timeouts, and memory caps. The service worker re-validates and re-enforces every limit before storing.
- Reject archives and executables. Do not render HTML attachments as live pages; extract text only.
- Content is untrusted data; show a once-per-session disclosure that included content goes to the model provider.
- Never store or log file passwords; if requested for a protected file, hold in memory only for the parse.
- Delete attachments with the task or on user request; provide "clear all attachments".

### Sensitive fields and sites
- Never read password, card number, or one-time-code fields into context or type into them by default.
- Default denylist covers banking, payments, and password managers; editable with warning.
- Redact `Authorization`, cookies, and token-like values from network observations, logs, recipes, and prompts.

### Question and elicitation handling
- MCP elicitation requests are labeled with the server, shown through the standard question UI, flagged if they ask for sensitive-looking values, and sent only after explicit submit.
- In unattended runs, pause and notify on any `write` or `irreversible` decision; never guess.

### Permissions
- `activeTab` where sufficient; `debugger` optional, requested from Settings only when the user turns on "Developer tools access".
- `<all_urls>` host access required for general automation; disclosed in onboarding and store listing.
- Any new permission requires a justification entry here.

| Permission | Justification |
| --- | --- |
| `sidePanel` | Primary UI |
| `tabs` | Tab listing, switching, opening, closing (tab context) |
| `activeTab` | Access to the active tab on user gesture |
| `scripting` | Inject snapshot and action executor |
| `storage` | Settings and small state |
| `identity` | OAuth for MCP servers |
| `offscreen` | Long-lived or DOM-dependent work (parsing, streams) |
| `alarms` | Resume and housekeeping for short-lived workers |
| `notifications` (if added) | Alert user to pending questions when panel is closed |
| `debugger` (optional) | Developer tools access, user-enabled: console and network log (URL paths only, no headers, bodies, or query values), and real mouse hover. Never used to evaluate JavaScript on a page. Chrome shows its debugging banner while attached; the tab is detached after 60 s of inactivity. |
| host `<all_urls>` | Automation across arbitrary sites |

### Secrets
- No API keys in the bundle.
- User keys and OAuth tokens only in local or session storage; never in sync storage, logs, or prompts.
- Prefer OAuth with short-lived tokens for MCP.

### Control and limits
- Stop halts before the next step; Stop while a question is pending cancels it.
- Defaults: 50 steps (8 in Ask mode), 3 consecutive failures, about 500k estimated tokens, and 8 questions per task, all configurable. Reaching a limit stops the task and reports why.

### Logging
- Local, reviewable action log (settings, "Action log"): skill, risk, decision (auto, approved, allowance, denied, blocked), site, and a short summary. Typed values, file contents, and page text are never recorded. No content or tokens in remote logs. Telemetry is opt-in and content-free.

## Privacy

- Page, tab, and file content is sent to the configured model provider and, where used, to MCP servers; disclose in onboarding, settings, and the privacy policy.
- Users can delete site notes, site maps, recipes, attachments, and history at any time.

## Store readiness

Single-purpose description; written permission justifications; privacy policy covering third-party data flows; no remotely hosted executable code.

## Reporting vulnerabilities

Private report to maintainers (add contact) with reproduction steps. No public issues for security problems.

## Review checklist for every change

- [ ] New content path delimited as data
- [ ] New skill has risk level, modes, and gate coverage
- [ ] No new permission without justification above
- [ ] No secrets in code, logs, prompts, recipes
- [ ] Stop, budgets, and limits still effective
- [ ] Tab and file inclusion rules still enforced
