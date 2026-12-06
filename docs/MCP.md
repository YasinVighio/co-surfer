# MCP.md: Co-Surfer

How Co-Surfer connects to Model Context Protocol (MCP) servers and exposes their tools to the agent. Requirements: FSD `FR-MCP-01` to `FR-MCP-14`.

## Scope by phase

- **v1: remote servers only.** Streamable HTTP and SSE transports. No extra install.
- **Later: local stdio servers** through an optional companion (Native Messaging host or localhost bridge). Not part of the base extension.

Browser extensions cannot spawn processes or speak stdio, which is why v1 is remote-only.

## Connection lifecycle

1. User adds a server URL (and optional headers) in settings.
2. Extension discovers auth requirements; OAuth runs through `chrome.identity.launchWebAuthFlow`.
3. Client initializes the session and lists tools (and resources and prompts where supported).
4. Tools register as `mcp__<server>__<tool>`.
5. At task start, enabled tools are merged with built-in skills; a compact index is sent and full schemas load on demand.
6. Calls route to the owning server; results return as untrusted data.
7. Status (connecting, connected, auth required, error) is visible in settings.

## Service worker considerations

- MV3 workers are terminated when idle. Prefer Streamable HTTP with request-scoped sessions and lazy re-initialization.
- Persist server config and session ids; reconnect on next call.
- If a long-lived stream is unavoidable, host it in an offscreen document.

## Tool management

- Enable or disable per server and per tool.
- Show tool counts; warn when the combined list is large.
- Support on-demand schema loading using `list_mcp_tools`.

## Risk classification

Priority:
1. User override in settings
2. Server tool annotations (read-only or destructive hints)
3. Default `write` (approval required)

Rules:
- Tools that send, delete, pay, post, or modify external systems are `write` or `irreversible`.
- After untrusted content was read in the same task, MCP `write` and `irreversible` tools require approval even with an allowance.
- Read-only MCP tools may be usable in Ask and Explore only if the user permits in settings.

## Resources and context

- MCP resources (when exposed) can be attached to context with `@`, appearing as chips like files, and treated as untrusted data.

## Elicitation (server asking the user)

If the SDK and server support elicitation, requests render through the standard question UI (FSD `FR-ASK-13`):
- Label with the server name.
- Flag sensitive-looking fields.
- Send answers only after explicit user submit; allow decline and cancel.

## Authentication and secrets

- Prefer OAuth with short-lived tokens; refresh in the worker.
- Tokens in `chrome.storage.local` or `session`; never sync, never log.
- API-key servers allowed with a warning that extension storage is not a vault.
- Disconnect removes tools and offers to clear tokens.

## Error handling

- Distinguish transport, auth, and tool errors.
- Short, actionable errors to the model; detailed errors to the user.
- Backoff retry for transient failures; stop on auth failure and prompt reconnect.

## Settings UI

Add server, connect, disconnect, status and last error, tool list with enable toggles and risk overrides, revoke access and clear tokens.
