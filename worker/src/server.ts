import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import pkg from '../../package.json' with { type: 'json' };
import { getDeploymentCatalog, getDeploymentSchema } from '../../src/browser-catalog.ts';
import { connectionUri, environments, guideDescription, sources, workspaceGuide, sourceDescription, environmentDescription, browserDescription } from '../../src/workspace-guide.ts';
import { entryGuides, readGuide, revision, searchGuides } from './guides.ts';

// Workers supports manual redirect handling. The shared reader rejects non-2xx responses.
// Cache public Playground files only. Neither search terms nor client headers are forwarded.
const publicDocument: typeof fetch = (url, init) => fetch(url, {
  ...init, redirect: 'manual', cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': 300, '300-599': -1 } },
});

const connectionWorkflow = entryGuides.find(guide => guide.uri === connectionUri)?.text;
const source = z.enum(sources).optional().describe(sourceDescription);
const environment = z.enum(environments).optional().describe(environmentDescription);
const browserAvailable = z.boolean().optional().describe(browserDescription);
const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const live = { ...readOnly, openWorldHint: true };
const identifier = z.string().min(1).max(100).regex(/^[a-zA-Z0-9_-]+$/);

// Text keeps results usable by clients that do not render structuredContent.
function result(data: Record<string, unknown>) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(data) }], structuredContent: data };
}

export function createGuideServer() {
  const server = new McpServer({
    name: 'joomengine-mcp', title: 'JoomEngine Playground Guide', version: pkg.version,
    websiteUrl: 'https://playground.joomengine.org/',
  }, {
    instructions: 'Start with playground_guide and read the returned guides with skills_read. Default to Playground in the agent browser. For builds or edits return an editable Complete site ZIP with Upload instructions unless otherwise requested. Preserve supplied projects. Choose environment joomla for an existing external Joomla site, desktop for a persistent Playground, or browserAvailable=false for fresh local Docker. This guide has no site access. Use the agent’s own authorized connection. Send only public search terms and routing choices. Keep project data, credentials and files local.',
  });

  server.registerTool('playground_guide', {
    title: 'Choose a JoomEngine workspace', description: guideDescription,
    inputSchema: z.strictObject({ source, environment, browserAvailable }), annotations: readOnly,
  }, args => result({ ...workspaceGuide(args, undefined, connectionWorkflow), revision }));

  server.registerTool('deployment_catalog', {
    title: 'Check available Playground deployments',
    description: 'Read the public catalogue of Joomla, JCB and PHP versions and built-in deployments. Pass deployId to read a listed recipe.',
    inputSchema: z.strictObject({ deployId: identifier.optional() }), annotations: live,
  }, async ({ deployId }) => result(await getDeploymentCatalog({ deployId, request: publicDocument })));

  server.registerTool('deployment_schema', {
    title: 'Read the deployment schema',
    description: 'Read the public Playground configuration schema or a named section. No site configuration is uploaded.',
    inputSchema: z.strictObject({ section: identifier.optional() }), annotations: live,
  }, async ({ section }) => result(await getDeploymentSchema(undefined, section, publicDocument)));

  server.registerTool('skills_search', {
    title: 'Find JCB documentation',
    description: 'Find JoomEngine guides by up to 12 public keywords. Returns the ten best matches and URIs for skills_read.',
    inputSchema: z.strictObject({ query: z.string().min(1).max(256) }), annotations: readOnly,
  }, ({ query }) => result(searchGuides(query)));

  server.registerTool('skills_read', {
    title: 'Read a JoomEngine guide',
    description: 'Read a joomengine://skills/ Markdown URI from playground_guide or skills_search. Pass nextOffset as offset to continue.',
    inputSchema: z.strictObject({ uri: z.string().min(1).max(2048), offset: z.int().nonnegative().optional() }),
    annotations: readOnly,
  }, ({ uri, offset }) => result(readGuide(uri, offset)));

  for (const { uri, heading, text } of entryGuides) {
    server.registerResource(uri.slice('joomengine://skills/'.length), uri, {
      title: heading, mimeType: 'text/markdown',
    }, () => ({ contents: [{ uri, mimeType: 'text/markdown', text }] }));
  }

  server.registerPrompt('playground_start', {
    title: 'Start in JoomEngine',
    description: 'Start or resume a project in Playground, Joomla, Docker or Desktop.',
    argsSchema: z.strictObject({ source, environment }),
  }, args => {
    const guide = workspaceGuide(args, undefined, connectionWorkflow);
    const text = [guide.url, ...guide.steps, ...guide.guides].filter(Boolean).join('\n\n');
    return { messages: [{ role: 'user', content: { type: 'text', text } }] };
  });

  return server;
}
