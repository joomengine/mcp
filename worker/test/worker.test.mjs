import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { Miniflare, Response } from 'miniflare';
import { smoke } from './smoke.mjs';

const contents = await readFile(new URL('../dist/index.js', import.meta.url), 'utf8');
const endpoint = new URL('https://mcp.joomengine.org/mcp');
const challenge = new URL('/.well-known/openai-apps-challenge', endpoint);
const playground = 'https://playground.joomengine.org/';
const recipe = { id: 'jcb-mcp', title: 'JCB + MCP', file: './jcb-mcp.json', joomla: ['6'] };
const fixtures = {
  'deploys/catalog.json': { deploys: [recipe] },
  'deploys/jcb-mcp.json': { id: recipe.id, title: recipe.title },
  'deploys/document.schema.json': { $defs: { language: { type: 'string' } } },
  'assets/manifest.json': { defaults: { joomlaVersion: '6.0.0' }, php: [{ version: '8.4' }], joomla: [] },
  'assets/version-catalog.json': { joomla: [{ version: '6.0.1', channel: 'stable', php: ['8.4'] }], jcb: [] },
};

function start(t, env = {}) {
  const unexpected = [];
  function serveFixture(request) {
    const path = new URL(request.url).pathname.slice(1);
    if (request.method !== 'GET' || request.url !== playground + path || !Object.hasOwn(fixtures, path)) {
      unexpected.push(request.method + ' ' + request.url);
      return new Response(null, { status: 404 });
    }
    return Response.json(fixtures[path]);
  }
  const worker = new Miniflare({ cf: false, workers: [{
    config: {
      name: 'guide', compatibilityDate: '2026-12-01', env,
      manifest: { mainModule: 'index.js', modules: { 'index.js': { type: 'esm', contents } } },
    },
    dev: { outboundService: { type: 'fetcher', handler: serveFixture } },
  }] });
  t.after(async () => {
    await worker.dispose();
    assert.deepEqual(unexpected, [], 'The Worker may fetch only the public Playground fixtures');
  });
  return worker;
}

test('MCP rejects unknown origins and only serves a configured domain challenge', async t => {
  const worker = start(t);
  assert.equal((await worker.dispatchFetch(endpoint)).status, 405);
  assert.equal((await worker.dispatchFetch(endpoint, {
    method: 'POST', headers: { Origin: 'https://evil.invalid' }, body: '{}',
  })).status, 403);
  assert.equal((await worker.dispatchFetch(challenge)).status, 404);
  const cors = await worker.dispatchFetch(endpoint, { method: 'OPTIONS', headers: { Origin: 'https://playground.joomengine.org' } });
  assert.equal(cors.status, 204);
  assert.equal(cors.headers.get('Access-Control-Allow-Origin'), 'https://playground.joomengine.org');
  assert.match(cors.headers.get('Access-Control-Allow-Headers'), /MCP-Method/);

  const configured = start(t, { OPENAI_APPS_CHALLENGE: { type: 'text', value: 'challenge-token' } });
  const response = await configured.dispatchFetch(challenge);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('Content-Type'), /^text\/plain/);
  assert.equal(await response.text(), 'challenge-token');
});

test('the deployment smoke check exercises both protocols against a local Worker', async t => {
  const worker = start(t);
  await smoke(worker.dispatchFetch);
});

test('the request body limit rejects otherwise valid MCP initialization', async t => {
  const worker = start(t);
  const message = JSON.stringify({
    jsonrpc: '2.0', id: 1, method: 'initialize',
    params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '1.0.0' } },
  });
  const send = body => worker.dispatchFetch(endpoint, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }, body,
  });
  const normal = await send(message);
  assert.equal(normal.status, 200);
  await normal.text();
  // Trailing JSON whitespace changes the body size without changing the request.
  const oversized = await send(message.padEnd(64 * 1024 + 1));
  assert([400, 413].includes(oversized.status), 'Unexpected oversized request status ' + oversized.status);
});

for (const [version, mode] of [['2026-07-28', { pin: '2026-07-28' }], ['2025-11-25', 'legacy']]) {
  test('Streamable HTTP guidance through MCP ' + version, async t => {
    const worker = start(t);
    const client = new Client({ name: 'worker-test', version: '1.0.0' }, { versionNegotiation: { mode } });
    const transport = new StreamableHTTPClientTransport(endpoint, { fetch: worker.dispatchFetch });
    try {
      await client.connect(transport);
      assert.equal(transport.protocolVersion, version);
      const { tools } = await client.listTools();
      assert.deepEqual(tools.map(tool => tool.name).sort(),
        ['deployment_catalog', 'deployment_schema', 'playground_guide', 'skills_read', 'skills_search']);
      for (const { name, annotations } of tools) {
        assert.equal(annotations.readOnlyHint, true);
        assert.equal(annotations.destructiveHint, false);
        assert.equal(annotations.idempotentHint, true);
        assert.equal(annotations.openWorldHint, name.startsWith('deployment_'));
      }

      async function call(name, args = {}) {
        const result = await client.callTool({ name, arguments: args });
        assert(!result.isError, result.content[0]?.text);
        assert(result.content.some(item => item.type === 'text' && item.text.length));
        return result.structuredContent;
      }
      const { resources } = await client.listResources();
      assert.equal(resources.length, 5);
      const uriRoot = 'joomengine://skills/SKILL.md';
      assert(resources.some(resource => resource.uri === uriRoot));
      const root = await client.readResource({ uri: uriRoot });
      assert.equal(root.contents[0].mimeType, 'text/markdown');
      assert.match(root.contents[0].text, /JCB/);

      const fresh = await call('playground_guide');
      assert.equal(fresh.environment, 'playground');
      assert.equal(fresh.url, playground + '?deploy=jcb-mcp&start=0');
      const prompt = await client.getPrompt({ name: 'playground_start', arguments: { source: 'fresh' } });
      assert(prompt.messages.some(({ content }) => content.text?.includes(fresh.url)));
      const direct = await client.getPrompt({ name: 'playground_start', arguments: { environment: 'joomla' } });
      const instructions = direct.messages.map(({ content }) => content.text).join('\n');
      assert.match(instructions, /github\.com\/joomengine\/mcp_package/);
      assert.match(instructions, /github\.com\/joomengine\/pkg-component-builder/);
      assert(!instructions.includes(fresh.url));
      assert(fresh.guides.includes('joomengine://skills/SKILL.md'));
      for (const uri of fresh.guides) {
        const guide = await call('skills_read', { uri });
        assert.equal(guide.uri, uri.split('#')[0]);
        if (guide.nextOffset !== null) {
          const next = await call('skills_read', { uri, offset: guide.nextOffset });
          assert.equal(next.offset, guide.text.length);
        }
      }
      for (const source of ['deployment', 'site']) {
        const provided = await call('playground_guide', { source, browserAvailable: false });
        assert.equal(provided.environment, 'playground');
        assert.equal(provided.url, playground + '?start=0');
      }
      for (const browserAvailable of [true, false]) {
        const existing = await call('playground_guide', { source: 'existing', browserAvailable });
        assert.equal(existing.environment, 'playground');
        assert.equal(existing.url, null);
        const joomla = await call('playground_guide', { environment: 'joomla', source: 'existing', browserAvailable });
        assert.equal(joomla.environment, 'joomla');
        assert.equal(joomla.url, null);
        assert(joomla.guides.includes('joomengine://skills/workflows/mcp.md'));
        assert.match(joomla.steps.join('\n'), /joomla:mcp:jcb-sync/);
        let page = await call('skills_read', { uri: 'joomengine://skills/workflows/mcp.md' });
        let workflow = page.text;
        while (page.nextOffset !== null) {
          page = await call('skills_read', { uri: page.uri, offset: page.nextOffset });
          workflow += page.text;
        }
        assert.equal(joomla.revision, page.revision);
        assert(joomla.steps.length > 0 && joomla.steps.every(step => workflow.includes(step)));
      }
      for (const args of [{ browserAvailable: false }, { environment: 'docker' }]) {
        const docker = await call('playground_guide', args);
        assert.equal(docker.environment, 'docker');
        assert.equal(docker.image, 'octoleo/joomengine:latest-mcp');
        assert.match(docker.compose, /docker-compose\.yml/);
        const commands = docker.steps.join('\n');
        assert.match(commands, /joomla:mcp:self-test/);
        assert.match(commands, /joomla:mcp:serve/);
      }
      const desktop = await call('playground_guide', { environment: 'desktop', browserAvailable: false });
      assert.equal(desktop.environment, 'desktop');
      assert.equal(desktop.packages, 'https://get.vastdevelopmentmethod.com/joomengine/-/packages');
      assert(Object.keys(desktop.formats).length >= 3);
      assert.match(desktop.steps.join('\n'), /workspace_attach/);

      const catalog = await call('deployment_catalog');
      assert.equal(catalog.defaults.joomlaVersion, '6.0.1');
      assert.equal(catalog.recipes[0].id, recipe.id);
      assert.equal((await call('deployment_catalog', { deployId: recipe.id })).manifest.id, recipe.id);
      assert.deepEqual((await call('deployment_schema', { section: 'language' })).schema, { type: 'string' });

      const { results, revision } = await call('skills_search', { query: 'Playground' });
      const { uri } = results[0];
      assert.match(uri, /^joomengine:\/\/skills\//);
      const guide = await call('skills_read', { uri });
      assert.equal(guide.revision, revision);
      assert(guide.text.length > 0);
      for (const [name, args] of [
        ['playground_guide', { source: 'unknown' }], ['playground_guide', { environment: 'unknown' }],
        ['playground_guide', { source: 'site', environment: 'docker' }],
        ['playground_guide', { source: 'site', environment: 'joomla' }],
        ['playground_guide', { source: 'fresh', environment: 'joomla' }],
        ['playground_guide', { source: 'deployment', environment: 'joomla' }],
        ['playground_guide', { environment: 'joomla', url: 'https://example.org/' }],
        ['playground_guide', { environment: 'joomla', token: 'invalid' }],
        ['skills_read', { uri: 'https://example.org/' }], ['skills_search', { query: ' ' }],
        ['deployment_catalog', { baseURL: 'https://example.org/' }], ['deployment_catalog', { deployId: 'missing' }],
        ['deployment_schema', { section: 'missing' }],
      ]) assert.equal((await client.callTool({ name, arguments: args })).isError, true, name);
    } finally { await client.close(); }
  });
}
