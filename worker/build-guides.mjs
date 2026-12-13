import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Use the same pinned checkout as the npm package. Only public Markdown is served.
const skills = fileURLToPath(new URL('../skills/', import.meta.url));
const root = join(skills, 'joomengine-jcb');
const { revision, files } = JSON.parse(await readFile(join(skills, 'manifest.json'), 'utf8'));
const entries = ['SKILL.md', 'AGENTS.md', 'testing/playground/README.md', 'workflows/delivery.md', 'workflows/mcp.md'];
if (!/^[0-9a-f]{40}$/.test(revision) || !Array.isArray(files) ||
    !entries.every(path => files.includes(path)) || new Set(files).size !== files.length) {
  throw new Error('Incomplete canonical Skills snapshot. Run npm run skills in the repository root.');
}

const guides = [];
for (const path of files) {
  if (!/\.md$/i.test(path)) continue;
  const parts = path.split('/');
  if (parts.some(part => !part || part.startsWith('.') || /[\\\0]/.test(part))) continue;
  const file = join(root, path);
  if (await realpath(file) !== file) throw new Error('Unexpected link in Skills snapshot.');
  const text = await readFile(file, 'utf8');
  if (!text.trim()) {
    if (entries.includes(path)) throw new Error('Empty entry guide ' + path);
    continue;
  }
  const heading = text.match(/^#[ \t]+(.+)$/m)?.[1].trim() || path;
  const uri = 'joomengine://skills/' + parts.map(encodeURIComponent).join('/');
  guides.push({ path, uri, heading, text, entry: entries.includes(path) });
}

const output = new URL('./generated/', import.meta.url);
await mkdir(output, { recursive: true });
await writeFile(new URL('guides.json', output), JSON.stringify({ revision, guides }) + '\n');
console.log('Indexed ' + guides.length + ' guides from joomengine/skills@' + revision + '.');
