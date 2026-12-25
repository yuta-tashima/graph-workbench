# CKO plan and execution-result viewer (RC2)

Graph Workbench remains a tool for conceptual business/software directed graphs and source traceability. CKO's reviewed work-plan DAG is an **additional dataset**, not a replacement for that architecture/design graph. No workflow runtime, approval operation, AI provider, retriever or task dispatch is added to the viewer.

## Synthetic sample

Open `public/CKO-Plan-Sample.html` offline. It displays the actual synthetic fixture plan prepared by a local CKO harness, with a metadata node, three dependent tasks, and each task's bounded method choices. Click a task to see its methods. The comparison uses the fixture's reported result, not a claim about real user work.

The local CKO fixture test generated its plan with `generateMethodWorkPlan`, refused to dispatch without approval, then used a synthetic fixture approval and pure in-process adapters. It ran five fixture actions (two simulated proposal rejections, fallback, baseline and report) and returned three accepted receipts. The same request replay executed zero additional actions. Even though two local call reservations appear, no actual model was invoked in this fixture and no external fees occurred.

## Private local projection

Given existing CKO `cko-work-plan/v1` or `/v2` JSON from the trusted local harness:

```powershell
# Choose a dedicated PRIVATE directory outside the public repository.
# PowerShell example: retain UTF-8 without BOM.
$json = node scripts/cko-plan.mjs --plan $planFile --receipt $resultFile --include-text
[IO.File]::WriteAllText($privateGraph, ($json -join [Environment]::NewLine), [Text.UTF8Encoding]::new($false))
```

Without a result, omit `--receipt`. Without `--include-text`, free-form goals and constraints are omitted; identifiers and digests can still be private metadata. Save the result under `graphs/design.graph.json` in a separate private project root and start the existing Graph Workbench read-only local server using that root. Do not use a public checkout or upload the private graph. The reserved `.graph-private/` path inside a project is blocked by Graph Workbench; use a separate private root for a graph you want to view.

The bridge checks the canonical CKO plan digest, structural task IDs/dependencies, zero external budget, method ordering and attempts, and the optional result's plan digest, receipt IDs, dependencies, method accounting and completion consistency. Plan-derived and result-derived graphs use the same stable IDs. Results are literally reported states from the supplied receipt; this is not independent journal verification, a signature, or an approval. Only trusted CKO's actual plan compiler and execution journal validate reviewed source/catalog bindings and execution. A valid projection is not sufficient to dispatch a task.

No file contents, query data or archive data are fetched by this command. It emits only JSON and never edits the original plan, approval or source. A new plan digest needs fresh review through CKO; displaying its result in Graph Workbench cannot approve it.

## Verify against the actual installed harness

For an explicitly trusted local CKO harness checkout, with no actual model calls, applications, or production jobs:

```powershell
node scripts/verify-cko-plan.mjs --harness $trustedCkoHarness --out $newPrivateFixtureDirectory
```

The script imports the existing local CKO work-order and canonical IR modules without modifying the CKO checkout. It writes synthetic fixture journals and projections to the newly created isolated directory only. The tool's normal GitHub release needs no CKO installation.
