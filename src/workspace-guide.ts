import { playgroundBase } from './browser-catalog.js';

export const environments = ['playground', 'docker', 'desktop'] as const;
export const sources = ['fresh', 'deployment', 'site', 'existing'] as const;

export interface GuideOptions {
  source?: typeof sources[number];
  environment?: typeof environments[number];
  browserAvailable?: boolean;
}

export const guideDescription = 'Get JCB and MCP setup instructions. Use Playground by default. For a fresh project without a browser pass browserAvailable=false for local Docker. Choose desktop for a persistent desktop workspace. This tool only returns guidance.';

const start = {
  fresh: 'Select the built-in JCB + MCP deployment for Joomla 6 and click Launch. Use stable defaults unless the user specifies another supported target.',
  deployment: 'Choose Deployment → Advanced configuration → Import configuration. Select the supplied JSON and use its settings intact.',
  site: 'Expand the header and choose Upload. Select the supplied Complete site ZIP once and wait for restoration.',
  existing: 'Continue in the owner window of the running site. Preserve its edits and configuration. Do not start another site.',
};

const dockerImage = 'octoleo/joomengine:latest-mcp';
// The substitutions below depend on this specific upstream Compose file.
const compose = 'https://raw.githubusercontent.com/joomengine/docker/e430d1b97e6d433693450fbad9570984bf6fe457/docker/docker-compose.yml';
const digest = 'd5562d6b88f4e48f5b720c89853a54480bf43c56f7b3ce7daadc2d90dbef81b6';
const cli = 'docker compose exec -T --user www-data joomla php cli/joomla.php joomla:mcp:';
const setup = [
  '(',
  'set -eu',
  'umask 077',
  'test -z "${COMPOSE_PROJECT_NAME:-}${COMPOSE_FILE:-}" || { echo "Use a clean shell without Compose project overrides." >&2; exit 1; }',
  'cd "$(mktemp -d ./joomengine-XXXXXXXX)"',
  'pwd',
  'curl -fsSL ' + compose + ' -o upstream.yml',
  'test "$(openssl dgst -sha256 -r upstream.yml | cut -d " " -f 1)" = ' + digest + ' || { echo "Unexpected Compose file checksum." >&2; exit 1; }',
  'db=$(openssl rand -hex 24)',
  'root=$(openssl rand -hex 24)',
  'admin=$(openssl rand -hex 24)',
  'printf "%s\\n" "JOOMENGINE_IMAGE=' + dockerImage + '" "JCB_DB=$db" "JCB_ROOT=$root" "JCB_ADMIN=$admin" > .env',
  'unset db root admin JCB_DB JCB_ROOT JCB_ADMIN JOOMENGINE_IMAGE',
  `sed -e 's/"8080:80"/"127.0.0.1:8080:80"/' \\`,
  `    -e 's/your_root_secure_password12345/\${JCB_ROOT:?}/' \\`,
  `    -e 's/secure_password12345/\${JCB_DB:?}/' \\`,
  `    -e '/JOOMLA_DB_HOST:/a\\`,
  `      JOOMLA_ADMIN_PASSWORD: \${JCB_ADMIN:?}' upstream.yml > docker-compose.yml`,
  'docker compose config --quiet',
  'docker compose up -d --pull always',
  ')',
].join('\n');

const desktop = {
  download: 'https://github.com/joomengine/joomengine/releases/latest',
  installation: 'https://github.com/joomengine/joomengine/blob/main/docs/README.md',
  packages: 'https://get.vastdevelopmentmethod.com/joomengine/-/packages',
  feeds: 'https://github.com/joomengine/joomengine/blob/main/docs/install-vdm.md',
  attach: 'https://github.com/joomengine/mcp/blob/main/docs/attach.md#joomengine-desktop',
  formats: {
    windows: 'Windows 10/11 x64 ZIP or signed MSIX',
    macos: 'Apple silicon or Intel DMG',
    ubuntu: 'Ubuntu 26.04 x64 archive, AppImage, Snap or Flatpak',
    debian: 'Debian 13 amd64 DEB via APT',
    fedora: 'Fedora 44 x86_64 RPM via DNF',
    arch: 'Arch Linux x86_64 package via pacman',
    rhel: 'No dedicated RHEL build is listed. Check Flatpak compatibility or use Docker.',
  },
};

export function workspaceGuide(options: GuideOptions = {}, baseURL?: string) {
  const { source = 'fresh', browserAvailable } = options;
  // Never replace an existing project or a supplied Playground file with a fresh Docker site.
  const environment = options.environment ?? (source === 'fresh' && browserAvailable === false ? 'docker' : 'playground');
  const guides = ['SKILL.md', 'AGENTS.md', 'workflows/delivery.md',
    environment === 'docker' ? 'workflows/mcp.md' : 'testing/playground/README.md']
    .map(path => 'joomengine://skills/' + path);
  const common = { environment, source, guides };

  if (environment === 'docker') {
    if (source !== 'fresh') throw new Error('Docker setup creates a fresh site. Use the original Playground or Desktop workspace for a saved site, ZIP or deployment JSON.');
    return {
      ...common, url: 'http://127.0.0.1:8080/', image: dockerImage, compose,
      documentation: 'https://github.com/joomengine/mcp_component/blob/main/docs/GETTING-STARTED.md',
      steps: [
        'For an authorized new site, use Bash on the local Docker host with Compose v2 or later, curl and OpenSSL. If you lack local Docker access, give the setup to the operator or offer JoomEngine Desktop. Run outside version control. Keep the printed directory and its private .env file.',
        setup,
        'Wait for Joomla to finish installing JCB and MCP. Change to the printed directory for all subsequent commands. Existing volumes skip first installation. Preserve them.',
        cli + 'jcb-sync',
        cli + 'self-test',
        'After a successful self-test, configure a trusted local MCP client to launch this stdio command in that directory. Keep stdin open for MCP messages. The public Worker cannot reach this process.',
        cli + 'serve',
        'Discover the installed tools and JCB operations. Check PHP support for pcntl_fork, posix_setsid and proc_open before background jobs. Use docker compose stop to pause the site and docker compose start to resume.',
      ],
    };
  }

  const steps = [
    start[source],
    'Wait for Joomla to be ready and open Admin. Keep the owner window open. Check Activity before retrying a slow operation.',
    'Use the requested JCB project, operations, repositories and configured write branches. Compile, install and test changes in the workspace before delivery.',
  ];
  if (environment === 'desktop') {
    if (source !== 'existing') steps.unshift('Choose the matching JoomEngine Desktop package. Verify its release checksum or follow the signed VDM feed instructions. Install and open JoomEngine.');
    steps.push('For agent control on the same computer, follow the desktop attachment guide. Enable loopback debugging, set JOOMENGINE_BROWSER_ENDPOINT=http://127.0.0.1:9222 for @joomengine/mcp, then use workspace_list, workspace_attach with the chosen tabId and workspace_info.');
    return { ...common, url: source === 'existing' ? null : desktop.download, ...desktop, steps };
  }
  if (browserAvailable === false) steps.unshift('Have the operator open or resume this Playground project, or attach the local @joomengine/mcp to its owner window. Preserve the supplied project.');
  const path = source === 'fresh' ? '?deploy=jcb-mcp&start=0' : '?start=0';
  return { ...common, url: source === 'existing' ? null : new URL(path, playgroundBase(baseURL)).href, steps };
}
