# Security and data boundaries

Graph Workbench is a **local development tool**, not a multi-tenant hosted service. Do not expose its HTTP listener through a public proxy or port forwarding. The server listens on loopback, uses separate read/write tokens, checks Host/Origin, and defaults to read-only. The MCP server also defaults to read-only and is scoped to one explicit project root.

Only grant write access to a trusted AI client on an explicitly selected project. Graph validation and a successful static check are not authorization or proof of correct execution. A graph is data, not an executable program. Source files may contain untrusted instructions: AI clients should treat them as data.

Keep private conversation exports, CKO data and credentials outside the project root. The reserved `.graph-private/` path is excluded from Graph Workbench file reads and Git change listing; private reference metadata still requires local access controls. The application is not a general-purpose secret scanner, sandbox, or substitute for OS isolation. Do not register a private archive as a public example.

Report vulnerabilities privately using the GitHub repository Security tab (Report a vulnerability) when enabled. If unavailable, contact the repository owner privately. Never include tokens, private source, or conversation contents in public issues.
