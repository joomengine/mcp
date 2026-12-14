import { playgroundBase } from './browser-catalog.js';

export const environments = ['playground', 'docker', 'desktop', 'joomla'] as const;
export const sources = ['fresh', 'deployment', 'site', 'existing'] as const;

export interface GuideOptions {
  source?: typeof sources[number];
  environment?: typeof environments[number];
  browserAvailable?: boolean;
}

export const guideDescription = 'Choose how to build or resume a JCB project. Default to Playground and return an editable Complete site ZIP. Choose joomla for a separately hosted site, desktop for the installed app or docker for fresh local JCB. Send routing choices only. This guide cannot access sites or accept files, URLs or credentials.';
export const sourceDescription = 'fresh for a new build, deployment for Playground JSON, site for a Complete site ZIP, existing for a running workspace. A separate Joomla site uses environment joomla with source existing or omitted.';
export const environmentDescription = 'Default to playground. Use joomla for an existing Joomla installation, desktop for JoomEngine Desktop or docker for a new local site.';
export const browserDescription = 'Set false only when browser operation is unavailable. Fresh work then defaults to Docker. Keep supplied projects in their original workspace.';

const start = {
  fresh: 'Select the built-in JCB + MCP deployment for Joomla 6 and click Launch. Use stable defaults unless the user specifies another supported target.',
  deployment: 'Choose Deployment → Advanced configuration → Import configuration. Select the supplied JSON and choose Use this deployment. Preserve its settings. This recipe recreates the setup and cannot restore subsequent edits. With an unattached local Playground MCP pass the parsed JSON as the workspace_open document.',
  site: 'In a clean, idle Playground choose Upload. Select the original Complete site ZIP once and wait for automatic restoration. Do not launch a fresh recipe or install it as an extension. Keep the original ZIP intact. With an unattached local Playground MCP use workspace_open({"idle":true}), artifact_load with kind site from JOOMENGINE_ARTIFACT_DIR, then site_restore with the returned id and verify workspace_info.',
  existing: 'Continue in the owner window of the running Playground. If using an attached client, verify the selected tab with workspace_info. Preserve its edits and configuration. Do not start another site.',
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
    windows: 'Windows 10/11 x64 portable ZIP, or MSIX with a trusted signature',
    macos: 'Apple silicon or Intel DMG',
    ubuntu: 'Ubuntu 26.04 x64 archive, AppImage, Snap or Flatpak',
    debian: 'Debian 13 amd64 DEB via APT',
    fedora: 'Fedora 44 x86_64 RPM via DNF',
    arch: 'Arch Linux x86_64 package via pacman',
    rhel: 'No dedicated RHEL build is listed. Check Flatpak compatibility or use Docker.',
  },
};

const joomlaSteps = [
  'Use the authorized Joomla installation. Reuse an existing authenticated connection first. Check the selected site, versions and permissions with a small read before changing anything. Choose the native server with HTTP or Composer, or the independent Node server.',
  'If @joomengine/mcp is already running with JOOMENGINE_COMPOSER_SITE and JOOMENGINE_MCP_COMPOSER_BIN, inspect provider_info({"provider":"composer"}), then use composer_tools and composer_call on that alias. See https://github.com/joomengine/mcp/blob/main/docs/joomla.md#reach-a-separate-native-joomla-site-over-composer-stdio for secure alias setup. The native_tools and joomla_tools in the Playground client target the browser site.',
  'Native PHP server: for compatible Joomla 6.1+ in the 6.x series and PHP 8.3+, install the stable https://github.com/joomengine/mcp_package ZIP via System → Install → Extensions → Upload Package File. Enable Web Services - JoomEngine MCP, API Authentication - Web Services Joomla Token and User - Joomla API Token. Set the canonical HTTPS API URL including any site subdirectory and /api/index.php. Follow https://github.com/joomengine/mcp_component/blob/main/docs/GETTING-STARTED.md for plugin and ACL setup.',
  'For either route use a dedicated Joomla API user and enable its token in its own profile. Have the operator enter credentials in the client secret store or a private local prompt. Never put tokens in chat, URLs, arguments, source, logs or guide calls. If secure entry is unavailable, have the operator configure the connection and resume with discovery.',
  'Native transport: connect directly to the HTTPS site base plus /api/index.php/v1/joomengine-mcp with a securely configured X-Joomla-Token or Bearer header. Grant core.login.api, mcp.access, mcp.execute and required Joomla permissions. A client that only supports OAuth needs a compatible adapter.',
  'Composer bridge to that native server: see https://packagist.org/packages/joomengine/mcp-client. Run composer require "joomengine/mcp-client:^1.0" and composer check-platform-reqs on the client. Set JOOMENGINE_MCP_URL to the HTTPS site base and inject JOOMENGINE_MCP_TOKEN privately. Launch ./vendor/bin/joomengine-mcp connect over stdio. See https://github.com/joomengine/mcp_component/blob/main/docs/CLIENT-CONNECTIONS.md.',
  'Independent Node alternative: https://www.npmjs.com/package/@joomengine/joomla-mcp uses Joomla Web Services. On Node 22.12+ run npm install --prefix . @joomengine/joomla-mcp in a private client directory. Copy node_modules/@joomengine/joomla-mcp/config/sites.single-site-readonly.example.json to sites.json. Set sites.company.api.baseUrl to the HTTPS site base and tokenEnv to JOOMLA_COMPANY_TOKEN. Inject the token privately. Set JOOMLA_MCP_CONFIG to the absolute config path and launch node_modules/.bin/joomla-mcp over stdio. Limit toolsets to discovery and the reads needed, including extensions.read for inventory and jcb.read for JCB.',
  'Page through tools/list using nextCursor. Use advertised joomla_sites_list, joomla_capabilities and joomla_extensions_list to identify the site and check for com_componentbuilder. Search with joomla_actions_search and inspect schemas with joomla_action_describe. For general Joomla work use only the requested features. JCB is needed for component development.',
  'If JCB is missing and installation is authorized, select the latest compatible stable ZIP from https://github.com/joomengine/pkg-component-builder/tags. Verify its SHA-512 against the stable pkg_component_builder entry in https://raw.githubusercontent.com/joomengine/Joomla-Component-Builder/refs/heads/6.x/componentbuilder_update_server.xml for Joomla 6. Check backup and rollback before installation.',
  'Use a permitted installer only if discovery explicitly exposes it. The standard MCP catalogues gate extension:install. Otherwise use authorized Joomla Administrator → System → Install → Extensions → Upload Package File, or a separately authorized shell at the Joomla root with php cli/joomla.php extension:install --path="$verifiedZip" pointing to the verified local ZIP. If neither is available, ask the administrator to install it. Never assume the Playground extension_install tool applies here.',
  'Verify JCB is installed and enable its Web Services (componentbuilderapiroutes) and Console (componentbuildercommands) plugins as needed. For native MCP refresh JCB definitions under JoomEngine MCP → Operations or run php cli/joomla.php joomla:mcp:jcb-sync. Rediscover and read a JCB record before authoring.',
  'Use only authorized operations. Native writes require mcp.write, native ACL and the returned approval, plan and apply flow. On Node add jcb.write or jcb.execute only as needed with a private approval secret. Node compiler jobs require PHP access on the Joomla host and the matching companion and actor. See https://github.com/joomengine/joomla-mcp/blob/main/docs/JCB.md. A read connection alone cannot compile.',
  'Verify persisted changes, follow jobs to completion and check downloaded installer size and SHA-256. Return the requested results. A remote Joomla installation has no implicit Playground export.',
];

function playgroundDelivery(baseURL?: string) {
  const reopen = new URL('?start=0', playgroundBase(baseURL)).href;
  return [
    'For a build or edit, follow any explicit deliverable. Otherwise save forms and editor buffers and choose Download → Complete site → Download. With the local Playground MCP use site_export({"format":"bundle"}) and retain the artifact with artifact_save or artifact_read. A deployment JSON, share link or extension installer cannot substitute for the editable site.',
    'For this default delivery give the user a newly named private Complete site ZIP, its SHA-256 and these instructions: open ' + reopen + ', choose Upload, select the ZIP once, wait for restoration, then open Admin → Component Builder and select the project. The ZIP can contain credentials. Keep it out of the public guide and public repositories.',
    'When delivering a Complete site ZIP, verify it in a separate clean browser profile when possible. Check the changed records and run the affected feature. Report any checks you could not run.',
  ];
}

export function workspaceGuide(options: GuideOptions = {}, baseURL?: string) {
  const { browserAvailable } = options;
  const source = options.source ?? (options.environment === 'joomla' ? 'existing' : 'fresh');
  // Losing browser access must never silently replace a supplied project with an empty site.
  const environment = options.environment ?? (source === 'fresh' && browserAvailable === false ? 'docker' : 'playground');
  const inPlayground = environment === 'playground' || environment === 'desktop';
  const guides = ['SKILL.md', 'AGENTS.md', 'workflows/mcp.md', 'workflows/delivery.md',
    ...(inPlayground ? ['testing/playground/README.md', 'testing/playground/agent-connections.md'] : [])]
    .map(path => 'joomengine://skills/' + path);
  const common = { environment, source, guides };

  if (environment === 'joomla') {
    if (source !== 'existing') throw new Error('Use joomla for an existing Joomla installation. Open Playground files in Playground or Desktop.');
    return { ...common, url: null, steps: joomlaSteps };
  }

  if (environment === 'docker') {
    if (source !== 'fresh') throw new Error('Docker setup creates a fresh site. Use the original Playground or Desktop workspace for a saved site, ZIP or deployment JSON.');
    return {
      ...common, url: 'http://127.0.0.1:8080/', image: dockerImage, compose,
      documentation: 'https://github.com/joomengine/mcp_component/blob/main/docs/GETTING-STARTED.md',
      steps: [
        'For an authorized new site, use Bash on the local Docker host with Compose v2 or later, curl and OpenSSL. For an existing Joomla installation choose environment joomla instead. For a persistent Playground choose desktop. If local Docker is unavailable, provide these setup steps to the operator. Run outside version control. Keep the printed directory and its private .env file.',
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

  const useDesktop = environment === 'desktop';
  const steps: string[] = [];
  if (useDesktop && source !== 'existing') steps.push(
    'On the authorized agent or user machine choose a matching Desktop build from ' + desktop.download + ' or ' + desktop.packages + '. Check the release checksum or signed feed fingerprint. Install and open JoomEngine with internet access.');
  if (useDesktop) steps.push(
    'For local control, preserve existing edits and wait for Saved locally before any restart. Follow ' + desktop.attach + ' for Qt or Windows WebView2 debugging on loopback only. Set JOOMENGINE_BROWSER_ENDPOINT=http://127.0.0.1:9222 for @joomengine/mcp on the same machine. Select workspace_list → workspace_attach with the chosen tabId → workspace_info. After delivery detach with workspace_close and relaunch normally.');
  steps.push(
    start[source],
    'Wait for Joomla, open Admin and verify the intended project, versions and prior changes. Keep the owner window open. Inspect Activity before retrying a slow operation.',
    'Read the linked Skills before authoring. Build in native JCB records and preserve existing identities. Use Init, Pull, Reset or Push only as requested, with the configured write branches. Compile, install and exercise changed features in this workspace.',
    ...playgroundDelivery(baseURL),
  );
  if (useDesktop) return { ...common, url: source === 'existing' ? null : desktop.download, ...desktop, steps };
  if (browserAvailable === false) steps.unshift('Keep this project intact. Have the operator open it in Playground or Desktop, or attach the local @joomengine/mcp to its owner window. A new Docker or external Joomla site cannot resume this file or session automatically.');
  const path = source === 'fresh' ? '?deploy=jcb-mcp&start=0' : '?start=0';
  return { ...common, url: source === 'existing' ? null : new URL(path, playgroundBase(baseURL)).href, steps };
}
