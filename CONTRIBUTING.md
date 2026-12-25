# Contributing

Use a dedicated fixture and a branch for proposed changes. Do not include private projects, CKO archives, conversation exports, credentials or user-specific paths in an issue or pull request.

1. Install the locked dependencies: `npm ci --ignore-scripts`.
2. For a viewer or schema change, run `npm run build`.
3. Run `npm test` (Node 22+ and JDK 17+, JDK 21 recommended).
4. Run `npm run verify:public -- --tracked` after intentionally staging the public files. When adding a public file, also update the explicit manifest.
5. Tell reviewers which graph semantics or relationships changed and which tests were actually run. Do not claim static analysis proves runtime correctness.

The opt-in local AI pilot is separate from the deterministic suite. It requires an already installed local model and a new disposable fixture. No model call is required for a normal contribution.

Report security vulnerabilities through a private channel rather than a public issue; see [SECURITY.md](SECURITY.md).
