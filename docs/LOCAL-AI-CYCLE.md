# RC4 local AI implementation pilot

This is an **opt-in synthetic fixture**, not a production automation engine. It uses the actual local MCP executable, an already installed tool-capable model on loopback, and a new disposable directory. No model download, cloud API, email/message delivery or source project write is intended. The normal product does not require Ollama.

The previously observed RC3 local model selected the new notification vertex and call edge. The pilot replays that exact proposal, supplements it with an explicitly fixture-only source link and behavior constraint (not a real notification: only a notification event marker on an accepted order), previews it, then uses separate explicit write authorization in the fixture. A signed human approval mechanism is not part of this demonstration. The task identifies a missing implementation before code exists.

```powershell
# Choose a NEW directory outside the repository. Ensure RAM is sufficient; don't run if another model is resident.
node scripts/local-ai-cycle.mjs prepare --out $newFixtureDirectory --model qwen3.5:2b
# Review the candidate; a rejected candidate never changes the fixture code.
node scripts/local-ai-cycle.mjs review --out $newFixtureDirectory
# Only if the code candidate has been manually inspected, its hash matches, and the review succeeds:
node scripts/local-ai-cycle.mjs finish --out $newFixtureDirectory --candidate-sha256 $reviewedHash
```

The model returns two proposed source edits. The host saves the candidate and usage separately, not the implementation. The optional review uses a conservative fixture-specific allowlist, **not** a general-purpose code safety validator or substitute for review. Even then the independent tests and actual task check are required. Finish preserves the existing source until candidate hash and guard checks succeed, refreshes only the code anchors, checks the saved task contract, and tests the known fixture. No external service is invoked. Rejected candidates should never be executed. For a stronger local model, the optional `qwen3.5:9b` is accepted if it is already installed and memory permits.

The demonstrated first 2B candidate nested the existing order inside an `original` property and bypassed the required `saveOrder` call. A separate static-only regression uses the exact rejected proposal without executing it: after source anchors are refreshed, the real graph task checker still blocks on the missing `e-save` relation. The second 2B candidate restored the required call but still nested the order. Both were rejected before code write or test execution. This distinguishes structural graph validation from business-level return-value validation.

## Actual RC4 outcome

- Qwen3.5 2B first attempt: 691 prompt / 87 output tokens, rejected for changing the result shape and bypassing save. Second: 755 / 73, save call restored, result shape still wrong. No execution or production code changes.
- Escalation to already installed Qwen3.5 9B: 755 / 73 tokens, one model-issued code proposal passed the fixture-specific review. The initial test-report aggregation expected TAP output while Node used a different reporter; fixed to make TAP explicit and replayed the identical approved candidate in a new disposable fixture, with no further model generation.
- Actual final MCP task check: two blockers before implementation, zero afterwards; new call observed, six source/test anchors matched. Two existing tests and four independent behavior assertions passed. Final status is review-required, not general correctness proof. The original fixture was unchanged, no external notification sent, no paid API.
- `examples/local-ai-result/` contains the actual final synthetic graph, model candidate, source, test fixture and hash-bound evidence from that run. The script is not a general execution or agent harness.
