# Release candidate 0.6.0-rc.5

## RC5 compatibility fix

The initial public RC4 GitHub Actions run passed Linux/Node 22 and 24 but Windows/Node 24 failed four Git comparison-dependent tests; Windows/Node 22 was cancelled by matrix fail-fast. RC5 uses native real paths and verifies physical directory identity when the path strings differ. A regression test covers directory aliases and rejection of nested roots. Matrix fail-fast is disabled; see GitHub Actions for actual hosted results. RC4 remains available as historical prerelease.

## Ready for review

- Minimal directed-graph viewer: hierarchy, source excerpts, design/observation and version comparison.
- Local MCP/REST/CLI, structural validation, preview/apply with hash conflicts, JS/TS/Java observation and static implementation checking.
- End-to-end reference cycle using the actual MCP stdio executable and an isolated disposable order fixture: preview, read-only denial, approved apply, stale conflict, pre-code blocker, implementation edit, source-anchor refresh, static recheck, existing and new behavior tests, live viewer update, Git comparison, and invalid-update retention.
- CKO evidence reference adapter, which selects exact citation IDs without copying conversation contents or archive locators. No real private bundle in the release files.

## RC1 predecessor verification

The previous candidate had the following verification results:

- 43/43 tests passed from the clean extracted public package; the manifest also matched the files staged in a temporary Git repository.
- Windows: locked offline npm installation, normal Babel, build, 43/43 tests, real Edge desktop/mobile, independent MCP SDK read-only checks.
- Self-design example: 49 nodes, 68 edges, 32/32 source anchors matched on Windows.
- Actual CKO CLI: two results, one explicit citation reference selected in memory; adapter passed. No conversation body, archive path, citation ID or actual private evidence file is included in the public package.

## RC2 changes

- Read-only CKO work-plan and reported result projection, including nested ordered methods and stable graph IDs, existing viewer comparison and locally generated synthetic CKO sample.
- Actual installed CKO work-order harness completed the synthetic five-action fixture; unapproved dispatch and replay extras both zero. No production dispatch or model calls by the fixture.

- RC2: 50/50 tests passed locally, from clean extracted staged package, and on Windows with locked offline npm installation. Real Edge desktop/mobile, hierarchy, source, comparison, CKO sample, zoom and no page errors; independent MCP SDK read-only checks (18 tools).
- Actual Codex CLI registration in an isolated read-only MCP configuration succeeded. The local model's 4,096-token context did not fit the 5,032-token initial request; no model-issued MCP call was verified. A larger-context local pilot remains to be tested once sufficient resources are available.

## RC3 changes and actual client verification

- MCP `--tools` narrows both enumeration and dispatch while preserving the default 18 read-only tools and explicit write requirement. Invalid lists fail closed.
- Real project (Graph Workbench itself): the development assistant used the real stdio MCP to read the existing self-design, preview and inspect the new tool-selection vertex and call edge, apply in an isolated development copy, create an implementation task, observe a pre-code blocker, implement the filter, refresh source links via MCP, and recheck. The planned new call was observed statically, with zero blockers and a review-required status, 35/35 anchors matched. This was not a production approval or runtime proof.
- Actual Codex with an isolated 16K alias of the installed local model timed out after 100 seconds before a tool call. Fixture graph unchanged; temporary alias removed. Normal configuration untouched.
- Direct local Ollama model smoke with the installed qwen3.5:2b and a one-tool MCP inventory: one actual model-issued graph_node call was executed and returned the expected synthetic label. Model reported 345 prompt and 39 output tokens; fixture graph unchanged. No external API and no model-authored graph or model-generated implementation was claimed by this smoke.
- The self-design includes 52 nodes, 71 edges and 35 source links.

## RC4 local AI end-to-end fixture

- The recorded RC3 model-generated graph proposal was previewed and applied in a new synthetic project with host-approved mock constraints; two 2B model code proposals were rejected, including a missing save-order call detected by static graph verification.
- The installed 9B model returned a correct candidate, manually reviewed in scope; the same candidate was replayed after fixing the test reporter aggregation. Actual task check: blockers 2 -> 0, call observed, 6/6 anchors, 2 existing tests + 4 independent behavioral checks. No external notification, no actual production modification, no external API.
- 57 regression tests in the local development checkout. The public package includes the synthetic evidence and opt-in two-phase model pilot.

## Public repository preparation

- English and Japanese landing pages, contribution guidance and dependency inventory, and a reproducible offline actual-AI result example with an Edge screenshot.
- The public repository enforces LF for text files via `.gitattributes`; source checksums refer to exact bytes. Keep this policy during checkout. A Windows CRLF checkout without this setting could invalidate source anchors.
- 58 regression tests passed in the clean staging tree; hosted CI is not yet verified.

## Public GitHub publication checklist

1. The owner approved public release under the MIT License. The license is included as LICENSE; the package remains private to prevent unintended npm publishing.
2. Use the clean release package, not the development workspace or CKO archive. Review the explicit public manifest and run `npm run verify:public` (and `-- --tracked` after staging in a fresh repository). Review source and examples for private data and secret values separately; manifest validation is not a secret scanner.
3. Install the locked dependencies, run `npm run build` and `npm test` with Node 22+ and JDK 17+ (JDK 21 recommended). Optional Graphviz provides improved layout. CI config is provided, but actual hosted GitHub Actions results require a repository and are not yet verified.
4. Real local model-authored graph proposal and a separately generated, reviewed implementation candidate passed the synthetic cycle. This does not verify ordinary Codex end-to-end or autonomous production execution; a real private project pilot remains optional. The included deterministic fixture check does not call a model.
5. Enable and verify private vulnerability reporting on GitHub. Publish the candidate as a prerelease, not a stable release. No npm publishing, remote deployment, paid API, or external AI service is required for the local tool.

## Limits

The graph's meaning, runtime behavior, order/conditions, dynamic calls and test coverage are not proven by static analysis. Source matching is path/symbol/hash/line based. Only the configured project is accessed by the tool, except for dependencies and authorized local executables needed for parsing or layout. Do not expose local HTTP to the internet. The CKO bridge is local-only; the original CKO data stays separate and remains read-only.
