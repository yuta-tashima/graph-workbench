# AI client connection (RC3)

Graph Workbench is not an agent or workflow execution engine. An external AI creates or revises the graph; the user reviews the graph; the external AI implements approved design and reports independent tests. The UI remains a viewer.

## Narrow the MCP tool inventory

The default MCP server still offers all 18 read-only tools. With `--write`, two additional write tools are available. For small-context clients, give only the operations needed for a stage. This applies to **both** the list and actual dispatch, not merely a prompt hint:

```powershell
# Read-only understanding. Use the local project root; do not publish its source.
node src/mcp.mjs --root $project --tools graph_scope,graph_node,graph_source,graph_validate
# Design proposal (preview, no actual change).
node src/mcp.mjs --root $project --tools graph_get,graph_patch_preview,graph_impact_patch
# An explicitly authorized, separate write session, only after review.
node src/mcp.mjs --root $project --write --tools graph_patch_apply
```

The option is a single comma-separated exact name list. Unknown, repeated, empty or unavailable names reject startup; selecting a write tool cannot grant write permission. The tool selection cannot prove human approval; keep the write process separate and pass only the approved patch/base hash. The graph source API is still bound to the authorized project; do not attach a private project to a remote AI without consent.

For local Codex, register these args in a separate pilot CODEX_HOME first. The client may still insert its own lengthy system prompt or require a larger model; selecting tools does not guarantee that a specific model fits or completes the call.

## Optional installed-model smoke test

With Ollama listening on loopback and an already installed local tool-capable model; do not run if another model is resident or RAM is constrained:

```powershell
node scripts/verify-local-model.mjs --model qwen3.5:2b
```

The script sends only the synthetic order fixture instruction and one actual MCP tool definition to localhost. It does not download models, use a cloud API, or expose a write tool. It rejects anything other than a single model-issued graph_node call for the synthetic n-create node, executes that through the actual MCP executable, checks the returned label and unchanged graph hash, and reports usage if supplied. It does not claim the model authored a complete graph or returned a final natural-language response. The optional smoke test is not part of the standard deterministic test suite.

Actual RC3 verification on a Windows PC: qwen3.5:2b produced one allowed tool call, the real MCP process returned the expected label, input 345 / output 39 tokens, fixture graph unchanged. No full autonomous code change was attempted by that small model. The separate 16K Codex probe timed out without a tool call; it is not a successful Codex integration test.
