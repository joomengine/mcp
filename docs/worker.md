# JoomEngine Playground Guide

The Cloudflare Worker helps an agent choose a workspace, check available deployments and find JCB documentation. The agent acts in its own browser, local Docker host or JoomEngine Desktop. Keep credentials, site files, deployment contents and private project details on that machine. Use public keywords for searches.

## Connect a client

After the operator verifies the public deployment, configure **Streamable HTTP** at `https://mcp.joomengine.org/mcp` with **no authentication**. Use a separate name if the local [npm server](../README.md#install-from-npm) is also connected. For clients that accept URL entries in `mcpServers`, use the following configuration.

```json
{
  "mcpServers": {
    "joomengine-guide": {
      "url": "https://mcp.joomengine.org/mcp"
    }
  }
}
```

The Worker supports MCP `2026-07-28` discovery and the `2025-11-25` initialization handshake. A browser GET of `/mcp` can return HTTP 405. Use GET `/` to inspect the package version and documentation revision, and an MCP client to test the tools.

## Choose the workspace

Call `playground_guide` on the Worker or `workspace_guide` on the npm server. Both return instructions. Choose the source before choosing where to work.

| Situation | Tool arguments | Expected handoff |
| --- | --- | --- |
| Fresh project with browser access | `{}` | Open [Playground with JCB + MCP](https://playground.joomengine.org/?deploy=jcb-mcp&start=0) and select Launch. |
| Fresh project without browser access | `{"browserAvailable":false}` | Set up local Docker with JCB and MCP. |
| Local container requested explicitly | `{"environment":"docker"}` | Use the same Docker instructions. |
| Persistent desktop workspace | `{"environment":"desktop"}` | Choose an installer or package feed and open the desktop app. |
| Supplied deployment JSON | `{"source":"deployment"}` | Import the configuration in Playground. |
| Complete site ZIP | `{"source":"site"}` | Upload the ZIP in Playground. |
| Running Playground | `{"source":"existing"}` | Keep the current owner window and its edits. |
| Existing Joomla installation | `{"environment":"joomla"}` | Check the site's own connection and available actions. No site address or token goes to the guide. |

Use `"environment":"playground"` to choose Playground explicitly. If browser access is unavailable for a supplied or existing project, arrange access to that workspace. A fresh Docker site cannot recover its state. Follow the returned Skills URIs with `skills_read`, passing each `nextOffset` as `offset` until it is null.

### Deliver and resume an editable project

For a Playground or Desktop build, follow the user's requested output. If unspecified, save edits, test the generated component and choose **Download → Complete site → Download**. Retain the new ZIP privately, verify its SHA-256 and give the user the following instructions.

1. Open [an idle Playground](https://playground.joomengine.org/?start=0) in a clean browser profile and choose **Upload**.
2. Select the Complete site ZIP once. Restoration starts automatically.
3. Wait for Joomla, open **Admin → Component Builder** and check the project and its latest changes.

Use the same procedure when a user returns with a ZIP. Preserve the original, check the restored site before editing and export under a new name. The ZIP contains private site data and can contain credentials. A JSON recipe repeats setup. A compiler ZIP installs an extension. See [artifact transfers](artifacts.md) for the local MCP equivalents.

### Connect an existing Joomla installation

The Worker and local client select the Joomla connection procedure from the active [Skills workflow](https://github.com/joomengine/skills/blob/main/workflows/mcp.md). Keep the procedure between the `joomengine:joomla-start` and `joomengine:joomla-end` comments. A client using an older snapshot without the markers points to the full workflow through `skills_read`.

Reuse a working connection. Otherwise the [native PHP package](https://github.com/joomengine/mcp_package) adds a Joomla MCP endpoint. Connect over authenticated Streamable HTTP or use the [Composer bridge](https://packagist.org/packages/joomengine/mcp-client) over stdio. The [Node server](https://github.com/joomengine/joomla-mcp/blob/main/docs/JCB.md) can connect independently through Joomla Web Services. Have the operator enter the dedicated API identity's token through the client’s secret manager. Keep credentials off the public Worker.

Check the target and permissions with a small read. Use [JCB](https://github.com/joomengine/pkg-component-builder/tags) for component development. Both standard MCP implementations restrict extension installation. Only invoke a discovered authorized installer. Otherwise use an authorized Joomla administrator or server shell. Verify installation, refresh definitions and rediscover actions before writing or compiling. The [canonical connection workflow](https://github.com/joomengine/skills/blob/main/workflows/mcp.md) covers the clients, grants and job prerequisites.

### Docker

The guide uses the [JoomEngine Compose project](https://github.com/joomengine/docker/blob/master/docker/docker-compose.yml) with `JOOMENGINE_IMAGE=octoleo/joomengine:latest-mcp`. Run the returned setup only on an authorized local Docker host. Keep the generated credentials private. A fresh installation loads JCB and MCP. Existing volumes retain their installed extensions when the image changes.

After initialization, use these commands in the project directory.

```sh
docker compose exec -T --user www-data joomla php cli/joomla.php joomla:mcp:jcb-sync
docker compose exec -T --user www-data joomla php cli/joomla.php joomla:mcp:self-test
```

For a trusted local MCP client, use that same working directory and launch the following command over stdio. Keep standard input open. [Local console and JCB operations](https://github.com/joomengine/mcp_component/blob/main/docs/GETTING-STARTED.md)

```sh
docker compose exec -T --user www-data joomla php cli/joomla.php joomla:mcp:serve
```

### Desktop

Choose a [desktop release](https://github.com/joomengine/joomengine/releases/latest) and follow the [platform installation instructions](https://github.com/joomengine/joomengine/blob/main/docs/README.md). The [VDM package repository](https://get.vastdevelopmentmethod.com/joomengine/-/packages) provides Linux packages. Follow the [signed feed guide](https://github.com/joomengine/joomengine/blob/main/docs/install-vdm.md) for Debian, Fedora or Arch. For local agent control, [attach the npm server](attach.md#joomengine-desktop) on the same computer and keep debugging bound to loopback.

## Read-only tools

| Tool | Use |
| --- | --- |
| `playground_guide` | Get the workspace instructions above. |
| `deployment_catalog` | Check public Playground releases and recipes. Pass `{"deployId":"jcb-mcp"}` for the built-in recipe. |
| `deployment_schema` | Read the public JSON schema. Pass a listed `section` to narrow the response. |
| `skills_search` | Search the bundled guides with a short `query` such as `JCB compiler`. |
| `skills_read` | Read a returned `uri`. For long documents, pass `nextOffset` as `offset` until it is null. |

Clients with prompt support can start with `playground_start`. Clients with resource support can browse the published `joomengine://skills/` entry points. Only the two deployment tools fetch live Playground documents. The build bundles public Markdown from [JoomEngine Skills](https://github.com/joomengine/skills) at a recorded revision. Rebuild to pick up guide changes.

## Verify locally

Use Node.js 24 and Git. Run from the repository root.

```sh
cd worker
npm ci
npm run build
npm test
```

The build resolves the guide snapshot, checks TypeScript and bundles the Worker with a Wrangler dry run. Local tests use Miniflare and fixture responses. These checks require no Cloudflare credentials.

CI also checks the published Playground catalogue and starts a disposable JCB site. To repeat those checks, run the following from `worker/` on a disposable Linux host with Docker Compose, Bash, curl, OpenSSL and a free loopback port 8080. The Docker check pulls the images, verifies JCB synchronization and self-test, reads Joomla system information over MCP stdio and removes only its temporary project and volumes.

```sh
npm --prefix .. ci
npm --prefix .. run build
node test/catalog-live.mjs
node test/docker-live.mjs
```

## Configure production once

1. In the Cloudflare account that owns the active `joomengine.org` zone, create or rename the Worker to `joomengine-mcp`. Confirm `mcp.joomengine.org` appears under **Domains**. If it is missing, choose **+ Add Domain**, select the `joomengine.org` zone, enter `mcp` as the subdomain and enable it for production. Keep [custom domain management](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/) in the dashboard.
2. Create an [account API token](https://developers.cloudflare.com/fundamentals/api/get-started/account-owned-tokens/) with **Specified Workers → joomengine-mcp → Individual Workers → Editor**. This [permission](https://developers.cloudflare.com/workers/authorization/workers/) lets GitHub deploy code to the existing Worker while the operator manages routing.
3. Configure the GitHub Actions `release` environment in `joomengine/mcp`.

| Name | GitHub setting | Value |
| --- | --- | --- |
| `CLOUDFLARE_API_TOKEN` | Secret | The restricted deployment token |
| `CLOUDFLARE_ACCOUNT_ID` | Variable or secret | The account ID of the Worker |
| `OPENAI_APPS_CHALLENGE` | Optional variable | The public domain verification value supplied by the submission portal |

Every six hours the Worker workflow compares the deployed documentation revision with the default branch of JoomEngine Skills. When they differ, the same build, tests, deployment and public verification run on main. This refreshes guidance without a new npm or private plugin release. The local npm client already checks for updates and retains an offline snapshot.

The [Worker workflow](../.github/workflows/worker.yml) checks pull requests without deployment credentials. Production deployment runs from `main` after verification. Use **Run workflow** on `main` to redeploy after a configuration change. Confirm a successful deployment with `npm run smoke` from the built `worker/` directory. The check contacts the public MCP endpoint and compares its guide revision with the local build.

When a domain challenge is configured, check `https://mcp.joomengine.org/.well-known/openai-apps-challenge` for the exact public value. Plugin review and publication are [separate steps](https://developers.openai.com/plugins/deploy/submission/).
