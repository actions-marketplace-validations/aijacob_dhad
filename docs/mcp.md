# MCP server

`dhad mcp` runs dhad as a Model Context Protocol server over stdio, so Claude Desktop, Claude Code, Cursor and other MCP clients can call it as tools. No install and no API keys.

## Tools

| Tool | What it does |
|---|---|
| `dhad_audit` | Check a URL, an HTML file or raw HTML. Returns the score and findings as Markdown, or the full report as JSON. Optional `pair` compares with the other language version. |
| `dhad_pair` | Compare the English and Arabic versions of a page. |
| `dhad_fix_html` | Apply the safe markup fixes to HTML and return the result with a list of changes. Writes nothing. |
| `dhad_logical_css` | Convert left/right CSS to logical properties and return the result. |
| `dhad_explain` | Explain a rule by id. |

## Setup

Claude Code, as a plugin (adds the skill, the `/dhad` command and the MCP server):

```text
/plugin marketplace add aijacob/dhad
/plugin install dhad@dhad
```

Claude Code, MCP server only:

```bash
claude mcp add dhad -- npx -y github:aijacob/dhad mcp
```

Claude Desktop, in `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "dhad": { "command": "npx", "args": ["-y", "github:aijacob/dhad", "mcp"] }
  }
}
```

Cursor, in `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "dhad": { "command": "npx", "args": ["-y", "github:aijacob/dhad", "mcp"] }
  }
}
```

From a local clone, use `"command": "node", "args": ["/path/to/dhad/bin/dhad.js", "mcp"]`.

## Then ask

- "Check https://example.com/ar/ for RTL problems."
- "Compare our English and Arabic pricing pages."
- "Fix the markup in this Arabic landing page" (paste the HTML).
- "Convert this stylesheet to logical properties."

## Notes

The server speaks newline-delimited JSON-RPC 2.0 and supports protocol versions 2025-06-18, 2025-03-26 and 2024-11-05. `dhad_audit` with a URL fetches the page, its stylesheets and its hreflang alternates, with the same private-network guard as the CLI. `dhad_audit` with a file path reads that file; give the server only folders you are happy for it to read.
