// Exercise a real v1 MCP client against the compiled Worker, using the published Playground data.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { Miniflare, Response } from 'miniflare';

const contents = await readFile(new URL('../dist/index.js', import.meta.url), 'utf8');
const endpoint = new URL('https://mcp.joomengine.org/mcp');
const allowed = new Set(['/assets/manifest.json', '/assets/version-catalog.json', '/deploys/catalog.json',
  '/deploys/document.schema.json', '/deploys/jcb-mcp.json']);
async function readPublicFile(request) {
  const url = new URL(request.url);
  assert.equal(request.method, 'GET');
  assert.equal(url.origin, 'https://playground.joomengine.org');
  assert(allowed.has(url.pathname) && !url.search);
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(25_000) });
  assert.equal(response.status, 200, url.pathname);
  return Response.json(await response.json());
}

const worker = new Miniflare({ cf: false, workers: [{
  config: {
    name: 'guide', compatibilityDate: '2026-12-01',
    manifest: { mainModule: 'index.js', modules: { 'index.js': { type: 'esm', contents } } },
  },
  dev: { outboundService: { type: 'fetcher', handler: readPublicFile } },
}] });
const client = new Client({ name: 'live-catalog-test', version: '1.0.0' });
async function call(name, args = {}) {
  const result = await client.callTool({ name, arguments: args });
  assert(!result.isError, result.content[0]?.text);
  return result.structuredContent;
}
try {
  await client.connect(new StreamableHTTPClientTransport(endpoint, { fetch: worker.dispatchFetch }));
  const fresh = await call('playground_guide');
  const id = new URL(fresh.url).searchParams.get('deploy');
  assert.equal(id, 'jcb-mcp');
  const joomla = await call('playground_guide', { environment: 'joomla', browserAvailable: false });
  assert.equal(joomla.environment, 'joomla');
  const workflow = 'joomengine://skills/workflows/mcp.md';
  assert(joomla.guides.includes(workflow));
  const connection = await call('skills_read', { uri: workflow });
  assert.equal(connection.revision, fresh.revision);
  assert(connection.text.length > 0);
  const catalog = await call('deployment_catalog');
  assert(catalog.recipes.some(entry => entry.id === id));
  const recipe = await call('deployment_catalog', { deployId: id });
  assert.equal(recipe.recipe.id, id);
  assert(recipe.manifest);
  const { sections } = await call('deployment_schema');
  assert(sections.length > 0);
  const { results } = await call('skills_search', { query: 'Playground' });
  const guide = await call('skills_read', { uri: results[0].uri });
  assert.equal(guide.revision, fresh.revision);
  console.log('Local Worker with MCP SDK v1 read', catalog.recipes.length, 'live recipes and', sections.length, 'schema sections.');
} finally {
  await client.close();
  await worker.dispose();
}
