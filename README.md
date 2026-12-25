# Graph Workbench

**Make software and business-process structure visible before asking AI to implement it.**

Graph Workbench is a local, graph-first design review tool for AI-assisted programming. An external AI creates and revises directed graphs; people explore and review them; the AI uses the reviewed structure as an implementation contract. It is not a drag-and-drop flowchart editor, a visual programming language, or an execution engine.

[日本語](README.ja.md) · [AI client setup](docs/AI-CLIENT-QUICKSTART.md) · [Security](SECURITY.md) · [Release notes](CHANGELOG.md)

![Actual local-AI synthetic order-processing example: graph comparison and linked source code](docs/images/local-ai-cycle.png)

## Try it

**No installation for the offline examples:** download or clone this repository and open one of these files in a local browser:

- [GraphWorkbench.html](public/GraphWorkbench.html) — explore a synthetic order-processing graph.
- [LocalAI-Cycle.html](public/LocalAI-Cycle.html) — compare the actual local model's graph proposal and reviewed implementation, including linked code.
- [CKO-Plan-Sample.html](public/CKO-Plan-Sample.html) — inspect a synthetic work plan and results from a CKO harness.

GitHub's source-file viewer does not run these HTML files. Download them and open locally. The current UI is primarily Japanese.

## Run locally

Requires Node.js 22+; Git is used for revision comparison, JDK 17+ for Java analysis (21 recommended), and optional Graphviz for layout. Ollama is **not** required for the graph viewer or normal tests.

```sh
npm ci --ignore-scripts
npm run build
npm test
npm start
```

Open the loopback URL and enter the **read token** printed by the process. Do not share tokens or expose the local HTTP server. To view Graph Workbench's own architecture:

```sh
node src/server.mjs --root . --file examples/self-design.graph.json
```

## Work with an AI client

1. Ask the AI to create or update a graph in a project. A directed graph can contain hierarchy, isolated nodes, cycles, multiple edge types, constraints, and path/symbol/line/hash source references.
2. Inspect it in the read-only viewer. Click a compound node to explore its internal graph.
3. Preview changes and inspect affected nodes; authorize a specific change before applying it.
4. Generate a task contract from the reviewed graph and give it to your AI. After implementation, review updated anchors, static call observations, and independent test results.

Create a graph without overwriting an existing file:

```sh
node src/cli.mjs init --root /path/to/project --file graphs/design.graph.json --id my-graph --title "My design"
node src/server.mjs --root /path/to/project --file graphs/design.graph.json
```

For an AI supporting local MCP over stdio, register this command in its local configuration:

```json
{
  "mcpServers": {
    "graph-workbench": {
      "command": "node",
      "args": ["/path/to/graph-workbench/src/mcp.mjs", "--root", "/path/to/project"]
    }
  }
}
```

Default access is read-only. For small models, select just the necessary tools with `--tools graph_scope,graph_node,graph_source,graph_validate`. Only start a separate write-enabled client for an explicitly reviewed graph change. CLI and local REST APIs are also provided.

## What has been verified

- Hierarchical graph exploration, source anchors, Git comparisons, patch previews and stale-hash rejection.
- JS/TS/Java static call analysis, graph-derived task contracts and implementation checks.
- A real local model issued MCP reads and a graph change proposal. In the synthetic RC4 pilot, two 2B candidates were rejected, a 9B candidate was reviewed and applied, and the required call and six source/test anchors were verified. Two existing tests and four independent checks passed. [Evidence and limitations](docs/LOCAL-AI-CYCLE.md).
- Local Windows Edge and independent MCP SDK smoke tests passed. End-to-end use through ordinary Codex and production autonomy are not established.

The status `review-required` means no current static blocker, **not** correctness, approval or proof of runtime behavior. Source references can become stale. Human review and independent tests remain necessary.

## More

- [CLI, REST and MCP reference (Japanese)](docs/API-REFERENCE.ja.md)
- [Graph schema](schema/graph.schema.json) and [patch schema](schema/patch.schema.json)
- [CKO local-only reference bridge](docs/CKO-INTEGRATION.md) and [plan projection](docs/CKO-PLAN.md)
- [Contributing](CONTRIBUTING.md) and [dependency information](docs/DEPENDENCIES.md)

Graph Workbench does not require a paid API, a web-hosted service, or bundled AI model weights. It is intended for trusted local development, not public multi-tenant deployment.

## License

Released under the [MIT License](LICENSE). Third-party dependencies retain their own licenses; see [dependency information](docs/DEPENDENCIES.md).
