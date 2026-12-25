# Dependency information

Graph Workbench does not bundle model weights, a third-party AI service, Node.js, JDK, Git, Graphviz or installed npm packages. The generated HTML viewers embed the project's JavaScript and synthetic fixture data.

The optional Babel parser/traverse and their transitive packages are pinned by package-lock.json. At the RC4 lockfile review, 17 entries declared MIT and one entry (picocolors) declared ISC. For installation use `npm ci --ignore-scripts`. Those dependencies are obtained from their respective distributions; their own notices and license terms apply. This lockfile inventory is not a supply-chain vulnerability audit.

The isolated local-model smoke tests require an already installed Ollama model. They are optional and do not distribute the models. The CKO adapter requires separately authorized local inputs and does not distribute CKO or its private data.
