import { createMcpHandler, hostHeaderValidationResponse } from '@modelcontextprotocol/server';
import pkg from '../../package.json' with { type: 'json' };
import { revision } from './guides.ts';
import { createGuideServer } from './server.ts';

const hostname = 'mcp.joomengine.org';
const handler = createMcpHandler(createGuideServer, { legacy: 'stateless', maxRequestBodySize: 64 * 1024 });
interface Env { OPENAI_APPS_CHALLENGE?: string }

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const rejected = hostHeaderValidationResponse(request, [hostname, 'localhost', '127.0.0.1', '[::1]']);
    if (rejected) return rejected;
    if (url.pathname === '/' && request.method === 'GET') {
      return Response.json({ name: 'JoomEngine Playground Guide', version: pkg.version, revision,
        endpoint: 'https://' + hostname + '/mcp', playground: 'https://playground.joomengine.org/' },
        { headers: { 'Cache-Control': 'no-store' } });
    }
    if (url.pathname === '/.well-known/openai-apps-challenge' && request.method === 'GET' && env.OPENAI_APPS_CHALLENGE) {
      return new Response(env.OPENAI_APPS_CHALLENGE, { headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain' } });
    }
    if (url.pathname !== '/mcp') return new Response('Not found', { status: 404 });

    const origin = request.headers.get('Origin');
    if (origin === null) return handler.fetch(request);
    if (![url.origin, 'https://playground.joomengine.org', 'https://chatgpt.com'].includes(origin)) {
      return new Response('Origin not allowed', { status: 403 });
    }
    const response = request.method === 'OPTIONS'
      ? new Response(null, { status: 204 })
      : await handler.fetch(request);
    const headers = new Headers(response.headers);
    headers.set('Access-Control-Allow-Origin', origin);
    headers.append('Vary', 'Origin');
    if (request.method === 'OPTIONS') headers.set('Access-Control-Max-Age', '600');
    headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Content-Type, Accept, MCP-Protocol-Version, MCP-Method, MCP-Name, MCP-Session-Id, Last-Event-ID');
    headers.set('Access-Control-Expose-Headers', 'MCP-Protocol-Version, MCP-Session-Id');
    return new Response(response.body, { status: response.status, headers });
  },
} satisfies ExportedHandler<Env>;
