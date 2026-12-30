# Tramme for other agents (MCP)

`tramme mcp [<folder>]` starts an MCP server on stdin and stdout over a Tramme project folder (the folder that holds `document.tramme.json`). Any agent that speaks MCP (Claude Code, Codex, an MCP client of your own) can then open the project, read it, change it, check it and render it, with the limits the editor has.

It is separate from the companion (`tramme agent`), which lends the editor's tools to the assistant inside the editor, turn by turn.

## Tools

| Tool | Input | What it does |
|---|---|---|
| `open_project` | `folder` | Opens a project folder; the other tools work on it. The folder given to `tramme mcp` is opened at start. |
| `get_document` | `path?` | The document, or the part a JSON Pointer names (`/compositions/main/layers/title`). Long answers are cut at 60 000 characters. |
| `list_nodes` | `query?` | The vocabulary: node and effect types with their properties, the project's plugins included (`tramme nodes`). |
| `apply_changes` | `label`, `ops` | JSON Patch operations (RFC 6902), applied to the document, validated (`tramme validate`), written only when valid. An invalid change is refused with why, and the document stays as it was. |
| `check` | `comp?` | The quality checks, folded by cause (`tramme check`): readability, the safe zone, timing, motion, the defects of the bench (`docs/ten-defects.md`). |
| `render_still` | `t` (1 to 12 times, s) | PNG frames under `renders/stills/` of the project (`tramme still`). |
| `render` | `format?` (mp4, webm, mov, gif), `name?` | The film under `renders/<name>.<format>` (`tramme render`). |

## The limits

- **The project's code runs in the browser's sandbox only.** Checking and rendering go through the command line, which never runs an expression or a plugin's code in its own process (`isolateExpressions`), as the editor runs them in its sandbox.
- **A change is one the editor would take.** It is validated against the vocabulary, the project's plugins included, before it is written; nothing half applied stays.
- **Nothing leaves the folder.** No path out of the project is read or written; the server writes only the document and the renders asked for, under `renders/`.
- **No network, no account, no provider.** The server calls no model and no paid service; the renders use this machine's Chrome and FFmpeg.
- **One agent at a time.** The server writes the document as the editor does; do not change the same project in the editor at the same moment.

## End to end, from a shell

The protocol is JSON, one message a line. This session opens a project, adds a title and checks the result:

```sh
mkdir -p demo && cat > demo/document.tramme.json <<'JSON'
{"schema":"tramme/1","meta":{"title":"Demo"},"tokens":{},"assets":{},"root":"main",
 "compositions":{"main":{"name":"Main","width":1280,"height":720,"fps":30,"duration":4,"layers":{},"order":[]}}}
JSON
( printf '%s\n' \
  '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"shell","version":"1"}}}' \
  '{"jsonrpc":"2.0","method":"notifications/initialized"}' \
  '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"apply_changes","arguments":{"label":"A title","ops":[{"op":"add","path":"/compositions/main/layers/title","value":{"type":"text","transform":{"position":[640,360]},"props":{"text":"Hello","size":96,"color":"#ffffff"}}},{"op":"add","path":"/compositions/main/order/-","value":"title"}]}}}' \
  '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"check","arguments":{}}}' \
  '{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"render_still","arguments":{"t":[1]}}}'
  sleep 60 ) | node packages/cli/src/main.ts mcp demo
```

Each answer comes back as a line: `Applied "A title": 2 operation(s).`, the checks' report, then the path of `demo/renders/stills/document_1.000.png`.

## In an agent

Claude Code:

```sh
claude mcp add tramme -- node /path/to/tramme/packages/cli/src/main.ts mcp /path/to/project
```

Any MCP client takes the same command: `node packages/cli/src/main.ts mcp <folder>`, on stdin and stdout. `packages/companion/test/project-mcp.test.ts` drives it with the MCP SDK's client.
