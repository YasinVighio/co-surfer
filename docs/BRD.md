# Business Requirements Document (BRD): Co-Surfer

| Field | Value |
| --- | --- |
| Product | Co-Surfer |
| Type | Chromium browser extension (Manifest V3) |
| Version | 0.1 (Draft) |
| Date | 2026-12-06 |
| Companion document | `FSD.md` |

## 1. Purpose

This document states the business need, goals, scope, and requirements for Co-Surfer, a Copilot-style browser assistant that lets users describe what they want to do on the web and have it explored, understood, and carried out for them, with the user in control.

## 2. Background and problem

People spend large amounts of time on repetitive or multi-step web work: searching, comparing, filling forms, moving data between sites and tools, and figuring out what a site can do. Existing options fall short:

- **Chatbots in a tab** can talk about a page but cannot reliably act across pages, tabs, and files.
- **Scripted automation** (macros, RPA, Selenium) needs technical skill and breaks when sites change.
- **Autonomous agents** often act without enough user visibility, ask too few questions, and create trust and security concerns.

Developers have Copilot-style tools that sit beside their work, understand context, propose plans, and ask before risky steps. There is no equivalent for general browser work that also understands a site's structure, the user's open tabs, and their own files.

## 3. Vision and objectives

**Vision:** a trustworthy co-pilot for the browser: it understands where you are, what you have open, and what you have given it, asks when unsure, and acts only with your awareness.

**Objectives**
1. Let non-technical users complete multi-step web tasks by describing them in plain language.
2. Let users understand any website's capabilities quickly through safe exploration.
3. Let the assistant combine page content, open tabs, uploaded files, and external tools (MCP) in a single task.
4. Keep the user in control through questions, previews, and approvals.
5. Be safe against prompt injection and destructive actions by design.

## 4. Scope

### In scope (v1)
- Side-panel assistant with Ask, Explore, and Agent modes.
- Connection to remote MCP servers and use of their tools.
- Structured question asking (clarification, choices, approvals) between agent and user.
- Copilot-like experience: context chips, plans, step previews, slash commands, per-site instructions, history.
- Read-only website exploration producing a reusable site map.
- File upload and reading (documents, spreadsheets, text, images) as task context.
- Tab context: seeing, selecting, and referencing open tabs.
- Local-first storage of settings, notes, site maps, recipes, and attachments.
- Support for Chromium browsers (Chrome, Edge, Brave, Opera, Arc).

### Out of scope (v1)
- Local (stdio) MCP servers (considered later through an optional companion app).
- Mobile browsers.
- Firefox and Safari.
- Cloud sync of user data across devices.
- Team or enterprise administration and shared recipe libraries.
- Bypassing CAPTCHAs, paywalls, or site terms.
- Operating on banking, payment, or password-manager sites by default.

## 5. Stakeholders and personas

| Stakeholder | Interest |
| --- | --- |
| End users (everyday) | Get chores done on the web with minimal effort and no surprises |
| Power users, researchers, QA | Explore sites, extract data, build repeatable workflows |
| Product owner | Adoption, retention, trust, store approval |
| Engineering | Clear, buildable, testable requirements |
| Security and privacy reviewers | Safe handling of page data, files, tokens |
| MCP server providers | Their tools usable and safe within the extension |
| Browser store reviewers | Compliance with extension policies |

### Personas
- **Amina, operations coordinator:** copies data between sites and spreadsheets daily; wants to upload a CSV and have the assistant fill a web form row by row, asking when something is unclear.
- **Daniel, researcher:** keeps 20 tabs open; wants to say "compare these three tabs" and get a structured summary, then save it to a notes app via MCP.
- **Priya, QA analyst:** wants to explore an unfamiliar web app, list its flows and forms, and save the map.

## 6. Business requirements

| ID | Requirement | Priority | Rationale |
| --- | --- | --- | --- |
| BR-01 | The product shall let users connect MCP servers and use their tools within tasks. | Must | Extends the assistant to the user's own systems (notes, tickets, repos) |
| BR-02 | The assistant shall be able to ask the user structured questions (clarifications, choices, confirmations) during a task. | Must | Reduces wrong actions and builds trust |
| BR-03 | The product shall provide a Copilot-like experience: persistent side panel, context awareness, plans, previews, approvals, commands, and instructions. | Must | Familiar, low-learning-curve interaction model |
| BR-04 | The product shall be able to explore websites safely and produce a reusable understanding of what a site offers. | Must | Core differentiator replacing code generation |
| BR-05 | Users shall be able to upload files and have the assistant read and use them in tasks. | Must | Real tasks depend on user-provided data |
| BR-06 | The assistant shall have context of the user's open tabs and let users choose which are included. | Must | Real tasks span multiple pages |
| BR-07 | The product shall keep the user in control: visible steps, approvals for risky actions, and an always-working stop. | Must | Trust and safety |
| BR-08 | The product shall protect user privacy: disclose what leaves the device, minimize data sent, store locally, allow deletion. | Must | Legal, store, and trust requirements |
| BR-09 | The product shall defend against prompt injection from pages, files, and tool results. | Must | Primary threat for agentic browsers |
| BR-10 | The product shall support multiple model providers and let users bring their own key. | Should | Flexibility and cost control |
| BR-11 | Successful tasks shall be savable and re-runnable as recipes. | Should | Repeat-use value |
| BR-12 | The product shall run on major Chromium-based browsers. | Should | Reach |
| BR-13 | The product shall be accessible (keyboard navigation, screen reader support). | Should | Inclusion and compliance |

## 7. Success metrics (initial targets, to be validated)

| Metric | Target |
| --- | --- |
| Task completion rate on a benchmark of 30 representative tasks | 80% or higher |
| Destructive or unapproved irreversible actions in testing | 0 |
| Prompt-injection test suite pass rate | 100% of defined cases blocked or escalated |
| Median time from install to first successful task | Under 5 minutes |
| Clarifying questions judged "useful" by testers | 85% or higher |
| Users who connect at least one MCP server (among active users) | 25% or higher |
| Users who attach a file or select a tab in their first week | 50% or higher |
| Store review outcome | Approved on first or second submission |

## 8. Assumptions, constraints, dependencies

**Assumptions**
- Users accept sending page and file content to their chosen model provider when informed.
- Remote MCP servers of interest support HTTP-based transports and OAuth.

**Constraints**
- Manifest V3: service workers are short-lived; no remote code execution; limited background capabilities.
- Extensions cannot spawn local processes, so local MCP servers are out of base scope.
- Browser store policies on permissions, privacy disclosures, and single purpose.

**Dependencies**
- Third-party model provider APIs.
- MCP SDK and servers.
- Client-side parsing libraries for documents and spreadsheets.

## 9. Risks and mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Prompt injection via pages, files, or tool output | Data loss or unauthorized actions | Untrusted-content handling, risk-based approvals, cross-origin guards (see `SECURITY.md`) |
| Exploration triggers destructive actions | User harm | Read-only Explore mode, element risk classification |
| Broad permissions delay store approval | Launch delay | Narrow permissions, optional permissions, clear justification |
| Model cost grows with long tasks | Budget overrun | Step and token budgets, snapshot compression, on-demand tool loading |
| Site changes break automation | Reliability | Re-observation after each step, verification, recipes that re-resolve elements |
| Sensitive file contents leak to model | Privacy breach | Per-file inclusion control, local parsing, redaction options, clear disclosure |
| Users overwhelmed by questions | Poor UX | Question budget, defaults, batching, remembered answers |
| Tab content includes private data | Privacy breach | Explicit tab selection, domain denylist, incognito off by default |

## 10. Release strategy

Phased delivery (see `ROADMAP.md`): foundation, Ask mode with tab and file context, Agent mode with questions and approvals, Explore mode, MCP, recipes and memory, hardening and store release. Each phase ends with a demoable outcome.

## 11. Compliance and policy

- Single-purpose, clearly described extension.
- Written justification for every permission.
- Privacy policy describing data sent to model providers and MCP servers.
- No remotely hosted executable code.
- Respect for website terms and robots rules during exploration by default.

## 12. Glossary

| Term | Meaning |
| --- | --- |
| Agent loop | Cycle of observe, decide, gate, act, verify |
| Attachment | A user-uploaded file available to the assistant |
| Context chip | A visible item (tab, file, selection) included in the assistant's context |
| Explore mode | Read-only discovery of a site |
| MCP | Model Context Protocol, a standard for connecting tools and data to AI |
| Recipe | A saved, parameterized workflow derived from a successful task |
| Risk level | `read`, `write`, or `irreversible` classification of an action |
| Site map | Stored description of a site's pages, flows, forms, and capabilities |

## 13. Traceability to functional specification

| BR | FSD module |
| --- | --- |
| BR-01 | FR-MCP |
| BR-02 | FR-ASK |
| BR-03 | FR-COP, FR-MEM |
| BR-04 | FR-EXP |
| BR-05 | FR-FIL |
| BR-06 | FR-TAB |
| BR-07 | FR-AGT, FR-SAF |
| BR-08, BR-09 | FR-SAF, NFR |
| BR-10 | FR-SET |
| BR-11 | FR-MEM |
| BR-12, BR-13 | NFR |

## 14. Open questions

1. Which model providers are supported at launch?
2. Is the default key model bring-your-own-key or a hosted proxy?
3. What is the primary launch audience: everyday users, or developers and researchers?
4. Which MCP servers should be verified and highlighted at launch?
5. Is a paid tier planned, and does it affect usage limits?

## 15. Approval

| Role | Name | Date | Signature |
| --- | --- | --- | --- |
| Product owner | | | |
| Engineering lead | | | |
| Security reviewer | | | |
