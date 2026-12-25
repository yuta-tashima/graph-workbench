# CKO integration — local evidence reference bridge

The first integration is intentionally narrow: AI may understand a project based on CKO retrieval, then create a Graph Workbench design with stable node IDs. A **separate private sidecar** connects a selected node to exact CKO citation IDs, keeping the public design JSON free of conversation contents.

## Interface

CKO's knowledge query emits a JSON context bundle containing `results[].result_id`, `results[].citation_ids`, and `citations[].citation_id`. The bridge works with that format and requires explicit selected citations. It does not call CKO automatically. It does not copy query strings, result text, archive locators, anchors or decision-history excerpts. The returned metadata is still private: citation and result IDs can be sensitive.

1. Run the usual CKO read-only query in CKO on the user's local PC, when authorized. Save its JSON output to a private directory outside the public repository; do not save it in public Graph Workbench examples.
2. The AI extracts relevant business/system requirements, with human-reviewed scope and publication decisions.
3. The AI makes/updates the design with the existing Graph Workbench MCP/CLI. Do not copy CKO contents into a public graph.
4. For an explicitly chosen vertex and citation ID, run the adapter with the saved CKO bundle. Example (paths and IDs are illustrative; substitute actual values from a local result):

```powershell
node scripts/cko-refs.mjs --root $project --node n-create --bundle $privateBundle --citation $selectedCitation
```

Use `--bundle -` for UTF-8 JSON on stdin. Multiple `--citation` arguments are permitted; only IDs present in the selected search results and citation table are accepted. The command returns JSON and does not write a file or change the CKO archive. The result may be saved in the application's reserved `.graph-private/` directory or outside the repository, e.g. by using PowerShell's UTF-8 file writing. Git ignores that directory. It is denied as a normal source-reference path by Graph Workbench. No automatic synchronization or upload is enabled.

The sidecar contains a graph ID, graph version hash, node ID and exact citation/result IDs. Revalidate the node and graph version when the design changes. Resolve references using CKO locally. This is evidence linkage, not an automatic proof or permission to publish text.

## Plan and execution harness integration

The [read-only CKO work-plan projection](CKO-PLAN.md) now maps a separate reviewed plan and reported result into the existing viewer. The execution/approval policy remains in CKO.

## Later integration

- CKO retrieval/harness supplies context and authentic evidence to the AI.
- Graph Workbench supplies human-readable design, stable IDs, a revision-bound task specification and static feedback.
- CKO's task/execution harness and WASMUP can separately supply command/test receipts if authorized.
- Private evidence and execution logs stay local; the public GitHub repository contains the tool and synthetic examples only.

The reference adapter is covered by synthetic CKO-shaped bundles; no real conversation bundle is shipped or used in these tests. An additional Windows smoke test passed using the actual local CKO query CLI (two results, one selected citation). The bundle and reference remained in process memory; no file was written and no archive locator, citation ID or conversation content was exported. The association was a technical smoke test, not a semantic review or persistent integration.
