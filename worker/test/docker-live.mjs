// Explicit integration run on a disposable Linux host with Docker Compose and port 8080 free.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { workspaceGuide } from '../../dist/workspace-guide.js';

const guide = workspaceGuide({ browserAvailable: false });
if (guide.environment !== 'docker' || guide.image !== 'octoleo/joomengine:latest-mcp') {
  throw new Error('Expected the fresh local Docker guide.');
}

const base = mkdtempSync(join(tmpdir(), 'mcp-docker-'));
// Ignore inherited Compose project, remote Docker host, and credential overrides.
const env = { PATH: process.env.PATH, HOME: base };
function project() {
  const entries = readdirSync(base, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && /^joomengine-[a-zA-Z0-9]{8}$/.test(entry.name));
  if (entries.length === 1) return join(base, entries[0].name);
}

function run(cwd, command, args, timeout, input) {
  return spawnSync(command, args, {
    cwd, env, timeout, input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'],
    maxBuffer: 4 * 1024 * 1024, killSignal: 'SIGKILL',
  });
}

let stage = 'Compose setup';
try {
  const installed = run(base, 'bash', ['-s'], 360_000, guide.steps[1]);
  const cwd = project();
  if (installed.status !== 0 || !cwd || installed.stdout.split('\n')[0] !== cwd) {
    console.error('Setup exit status', installed.status, 'project created', Boolean(cwd));
    throw new Error();
  }
  console.log('Started', guide.image, 'in an isolated Compose project.');

  stage = 'Joomla initialization';
  const exec = ['compose', 'exec', '-T', '--user', 'www-data', 'joomla'];
  const deadline = Date.now() + 240_000;
  while (run(cwd, 'docker', [...exec, 'sh', '-c',
    'test -s configuration.php && test ! -e .joomla-initializing && test -d administrator/components/com_componentbuilder'],
    10_000).status !== 0) {
    if (Date.now() >= deadline) throw new Error();
    await pause(3000);
  }

  for (const operation of ['jcb-sync', 'self-test']) {
    stage = 'joomla:mcp:' + operation;
    const result = run(cwd, 'docker', [...exec, 'php', 'cli/joomla.php', stage], 60_000);
    if (result.status !== 0) throw new Error();
    if (operation === 'self-test') {
      const response = JSON.parse(result.stdout);
      if (response.protocol !== 'joomla-mcp/1' || response.ok !== true) throw new Error();
    }
    console.log(stage + ' passed');
  }

  stage = 'MCP initialization';
  const client = new Client({ name: 'joomengine-docker-test', version: '1.0.0' });
  try {
    const transport = new StdioClientTransport({
      command: 'docker', args: [...exec, 'php', 'cli/joomla.php', 'joomla:mcp:serve'],
      env, cwd, stderr: 'ignore',
    });
    await client.connect(transport, { timeout: 30_000 });
    stage = 'MCP tools/list';
    const { tools } = await client.listTools(undefined, { timeout: 30_000 });
    if (!tools.some(tool => tool.name === 'joomla_action_read')) throw new Error();
    stage = 'system.info over MCP';
    const result = await client.callTool({ name: 'joomla_action_read', arguments: {
      action: 'system.info', transport: 'cli',
    } }, undefined, { timeout: 30_000 });
    const version = result.structuredContent?.response?.data?.joomlaVersion;
    if (result.isError || !version) throw new Error();
    console.log('Docker stdio returned system.info for Joomla', version);
  } finally {
    await client.close();
  }
} catch {
  // Docker diagnostics can include generated credentials. Report only the failing stage.
  console.error('Docker integration failed during ' + stage);
  process.exitCode = 1;
} finally {
  const cwd = project();
  if (cwd && existsSync(join(cwd, 'docker-compose.yml'))) {
    const cleanup = run(cwd, 'docker', ['compose', '-f', 'docker-compose.yml', 'down', '--volumes'], 60_000);
    if (cleanup.status !== 0) {
      console.error('Temporary Compose project cleanup failed.');
      process.exitCode = 1;
    }
  }
  rmSync(base, { recursive: true, force: true });
}
