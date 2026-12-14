import assert from 'node:assert/strict';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import pkg from '../../package.json' with { type: 'json' };
import snapshot from '../generated/guides.json' with { type: 'json' };

const { revision } = snapshot;

const endpoint = new URL('https://mcp.joomengine.org/mcp');
const tools = ['deployment_catalog', 'deployment_schema', 'playground_guide', 'skills_read', 'skills_search'];

export async function smoke(fetcher = globalThis.fetch) {
  // Never follow a redirect to a different service. Preserve the client's cancellation signal.
  async function request(input, init = {}) {
    const url = new URL(input.url ?? input);
    assert.equal(url.origin, endpoint.origin);
    const callerSignal = init.signal ?? input.signal;
    const timeout = AbortSignal.timeout(35_000);
    const signal = callerSignal ? AbortSignal.any([timeout, callerSignal]) : timeout;
    return fetcher(input, { ...init, redirect: 'manual', signal });
  }

  const root = await request(new URL('/', endpoint));
  assert.equal(root.status, 200);
  const status = await root.json();
  assert.equal(status.endpoint, endpoint.href);
  assert.equal(status.version, pkg.version);
  assert.equal(status.revision, revision);
  if (process.env.OPENAI_APPS_CHALLENGE) {
    const challenge = await request(new URL('/.well-known/openai-apps-challenge', endpoint));
    assert.equal(challenge.status, 200);
    assert.equal(await challenge.text(), process.env.OPENAI_APPS_CHALLENGE);
  }

  for (const [version, mode] of [['2026-07-28', { pin: '2026-07-28' }], ['2025-11-25', 'legacy']]) {
    const client = new Client({ name: 'joomengine-smoke', version: pkg.version }, { versionNegotiation: { mode } });
    const transport = new StreamableHTTPClientTransport(endpoint, { fetch: request });
    async function call(name, args = {}) {
      const result = await client.callTool({ name, arguments: args });
      assert(!result.isError, name + ' failed: ' + result.content[0]?.text);
      assert(result.structuredContent, name + ' did not return structured content');
      return result.structuredContent;
    }
    try {
      await client.connect(transport);
      assert.equal(transport.protocolVersion, version);
      const listed = await client.listTools();
      assert.deepEqual(listed.tools.map(tool => tool.name).sort(), tools);
      assert(listed.tools.every(tool => tool.annotations?.readOnlyHint === true));

      const fresh = await call('playground_guide');
      assert.equal(fresh.url, 'https://playground.joomengine.org/?deploy=jcb-mcp&start=0');
      assert.equal(fresh.revision, revision);
      assert.match(fresh.steps.join('\n'), /Download → Complete site → Download/);
      const restore = await call('playground_guide', { source: 'site' });
      assert.equal(restore.url, 'https://playground.joomengine.org/?start=0');
      assert.match(restore.steps.join('\n'), /Upload/);
      const joomla = await call('playground_guide', { environment: 'joomla' });
      assert.equal(joomla.environment, 'joomla');
      assert.equal(joomla.source, 'existing');
      assert.equal(joomla.url, null);
      assert.match(joomla.steps.join('\n'), /joomla:mcp:jcb-sync/);
      const docker = await call('playground_guide', { browserAvailable: false });
      assert.equal(docker.environment, 'docker');
      assert.equal(docker.image, 'octoleo/joomengine:latest-mcp');
      const desktop = await call('playground_guide', { environment: 'desktop' });
      assert.equal(desktop.packages, 'https://get.vastdevelopmentmethod.com/joomengine/-/packages');
      assert.equal(desktop.url, 'https://github.com/joomengine/joomengine/releases/latest');
      const catalog = await call('deployment_catalog');
      assert(catalog.recipes.some(recipe => recipe.id === 'jcb-mcp'));
      const recipe = await call('deployment_catalog', { deployId: 'jcb-mcp' });
      assert.equal(recipe.recipe.id, 'jcb-mcp');
      assert(recipe.manifest);
      const schema = await call('deployment_schema');
      assert(schema.sections.length > 0);
      const search = await call('skills_search', { query: 'Playground' });
      assert.equal(search.revision, revision);
      const guide = await call('skills_read', { uri: search.results[0].uri });
      assert.equal(guide.revision, revision);
      assert(guide.text.length > 0);
      console.log('Verified', fetcher === globalThis.fetch ? endpoint.href : 'local Worker', 'MCP', version, 'release', pkg.version, 'guides', revision);
    } finally {
      await client.close();
    }
  }
}

if (import.meta.main) await smoke();
