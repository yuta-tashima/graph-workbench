import fs from 'node:fs';
const json=filename=>JSON.parse(fs.readFileSync(new URL(filename,import.meta.url),'utf8'));
fs.writeFileSync(new URL('src/schemas.mjs',import.meta.url), 'export const GRAPH_SCHEMA='+JSON.stringify(json('schema/graph.schema.json'))+';\nexport const PATCH_SCHEMA='+JSON.stringify(json('schema/patch.schema.json'))+';\n');
