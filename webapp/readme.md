# Steps to Run

Welcome! Follow these steps to install and run the frontend dev server.

**Prerequisites:**

- **Ensure you have the correct Node.js version**

  Use the Node.js version configured in `.github/workflows/frontend-build.yml`,
  within the `engines.node` range in `webapp/package.json`.

- **Enable Corepack**

  To ensure that Corepack is enabled, run the following command:

  ```bash
  corepack enable
  ```

  Corepack uses the pnpm version pinned in `webapp/package.json`. Run
  `pnpm install --frozen-lockfile` from `webapp/` before running frontend scripts.

**Installation Steps:**

1. **Build the Backend Server**

   Navigate to the `deploy` directory and execute the build script. This script will handle cloning necessary repositories and building the backend. It also installs all frontend dependencies and builds it as well.

   _For macOS/Linux:_

   ```bash
   cd deploy
   ./build.sh
   ```

   _For Windows:_

   ```bash
   cd deploy
   ./build.bat
   ```

2. **Navigate to the Directory with Build Artifacts**

   Change your current directory to the `cloudbeaver` folder within the `deploy` directory.

   ```bash
   cd cloudbeaver
   ```

3. **Run the Backend Server**

   Start the backend server by running the execution script.

   _For macOS/Linux:_

   ```bash
   ./run-cloudbeaver-server.sh
   ```

   _For Windows:_

   ```bash
   ./run-cloudbeaver-server.bat
   ```

4. **Navigate to the Webapp Directory**

   Open a new terminal window or tab, and change your directory to the web application's product folder.

   ```bash.
   cd webapp/packages/product-default
   ```

5. **Run the Web Application**

   Start the web application development server, specifying the backend server's URL. The default URL is `http://localhost:8978/`.

   _For macOS/Linux:_

   ```bash
   server=http://localhost:8978/ pnpm dev
   ```

   _For Windows Command Prompt:_

   ```cmd
   set server=http://localhost:8978/ && pnpm dev
   ```

   _For Windows PowerShell:_

   ```powershell
   $env:server="http://localhost:8978/"; pnpm dev
   ```

You should see a message with URL of your running dev server like below

> ➜ Local: http://localhost:8080/

# Developing in VSCode

VSCode offers dedicated tasks to streamline development with our project, making it the recommended environment for working on the CloudBeaver Frontend.

To access these tasks, press `F1` (or `Cmd/Ctrl + Shift + P`) in VSCode, select "Tasks: Run Task" from the command palette, and then choose the desired task from the list.

To start the local development server, follow these steps:

1.  Execute the **Build CE** task. This task builds both the backend and frontend.
2.  Run the **Run Backend CE** task to start the backend server.
3.  Run the **Run DevServer CE** task.

These steps will launch the frontend in development mode and proxy API requests to your locally running backend, accessible at `http://localhost:8080/`.

## Production build and Vite upgrades

Run `pnpm bundle` from `packages/product-default`. It generates the GraphQL SDK,
builds TypeScript project references, and then runs Vite. The application bundle
is written to `packages/product-default/lib`, while shared packages expose their
compiled JavaScript from their own `lib` directories.

### `cloudbeaver-dam-remote`

CloudBeaver DAM Remote is a separate frontend for browsing database objects and
their properties. It requires a configured CloudBeaver backend with accessible
connections. It does not include the administration UI, SQL Editor, or Data
Viewer, and does not change the permissions enforced by the backend.

From `webapp/`, run `pnpm --filter @cloudbeaver/product-dam-remote bundle` to build
it into `packages/product-dam-remote/lib`. For local development, run
`server=http://localhost:8978/ pnpm --filter @cloudbeaver/product-dam-remote dev`.

### Shared build configuration

`packages/product-base` owns the shared build configuration. When updating Vite,
check its [migration guide](https://vite.dev/guide/migration) and preserve these contracts:

- `index.html`, `sso.html`, and `ssoError.html` are separate HTML entries.
  Their input paths are absolute so the production build and development dependency
  scan resolve the same files when Vite's root is the product's `src` directory.
  `baseHtmlPlugin` expands their templates and leaves `{ROOT_URI}` and
  `{STATIC_CONTENT}` for the server. Keep `base: './'` so generated asset URLs also
  work when the application is served below a path prefix.
- `manualChunks` uses Rolldown's `$initial` tag to group modules reached through
  static imports from the main HTML entry. Rolldown handles the secondary
  entries and their dependencies. Large lazy features use separate chunks for
  modules reached through a single dynamic entry. The remaining lazy application
  modules are grouped into `shared-async`, `plugins-async`, and `vendor-async`.
  The Lingui catalog loader stays in the startup `core` chunk, while the compiled
  catalogs load on demand from `messages/<language>` chunks. Each catalog
  includes its English fallbacks. Compare the HTML entry's static imports and
  the requests made by the running app, including the SSO pages.
- Vite preloads chunk dependencies and loads stylesheets for lazy screens.
  When changing chunk groups, compare cold-browser startup time, transferred
  JS/CSS, and request counts against the target branch using the same backend
  and network profile. Verify SQL Editor styles after opening it in a separate
  browser tab.
- Tailwind scans explicitly registered workspace sources through `@source`.
  Paths are centralized in `webapp/tailwind.sources.css` and
  `webapp/common-react/tailwind.sources.css`; Enterprise products also import
  their own workspace's `tailwind.sources.css`.
  Product roots contain little component code, so automatic source detection
  alone misses shared utilities. Check emitted utility selectors as well as
  successful CSS compilation.
- Public assets are collected from the product's `@cloudbeaver/*` dependency graph
  through the `node_modules` workspace links.
- The production-only service worker uses `injectManifest` and precaches preload
  icons. Compare cold loads separately from loads with existing browser caches.
- Ladle instruments files containing `.stories.` as JavaScript. Keep story
  styles named `*.css`, without `.stories.`, so its transform does not inject
  JavaScript into CSS before Vite's CSS minification.
  The root workspaces retain a targeted `@ladle/react>vite` override because
  Ladle's own Vite dependency is older than the UI-kit's. Removing it mixes
  Vite instances and breaks the SVG-to-React transform. Recheck this override
  when Ladle supports the workspace's Vite version.

For migration checks, run the product bundle, `pnpm lint`, and `pnpm test`.
Tests discover compiled `lib/**/*.test.js`; leftover outputs from another branch
can refer to test sources that no longer exist. Confirm the corresponding source
files before diagnosing those failures. Verify React and CSS hot updates in the
development server, and check production startup and lazy-loaded features in a
browser.

Related upstream guidance:
[Rolldown manual splitting](https://rolldown.rs/in-depth/manual-code-splitting),
[React plugin migration](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react/CHANGELOG.md),
[legacy plugin changes](https://github.com/vitejs/vite/blob/main/packages/plugin-legacy/CHANGELOG.md),
and [Tailwind source detection](https://tailwindcss.com/docs/detecting-classes-in-source-files).

## Workspace roots

Each product or tool installs from its own workspace root: `cloudbeaver/webapp`,
`cloudbeaver-ee/webapp`, `cloudbeaver-dam/webapp`, or `dbeaver-web-widgets/widgets`.
Enterprise includes CE and Widgets sources from sibling checkouts; DAM includes
the Enterprise workspaces as well. Widgets includes only shared `@dbeaver/*`
packages and lint tooling. Source packages are linked in place, so
reuse the lockfile of the workspace you are working on and repeat its install
when switching between workspaces in the same sibling checkouts. Use separate
sets of checkouts for simultaneous installs or builds.

When switching from a Yarn PnP branch, remove its generated `.pnp.cjs` and
`.pnp.loader.mjs` files before running pnpm; some tools load them automatically.

## Lint and formatting

Run `pnpm lint` from `webapp/` to lint `packages/` with Oxlint. For a smaller
check, pass paths relative to `webapp/` (`pnpm lint -- packages/core-utils/src`)
or use the package's `lint` script. CI continues to lint changed source files.
Oxlint loads the shared `@cloudbeaver/lint-rules` configuration and custom
rules. Use `pnpm --filter @cloudbeaver/lint-rules test` to test the rules.
Storybook-specific checks that require the old linter are no longer run; use
`pnpm --filter @cloudbeaver/storybook build-storybook` to validate stories.
Oxfmt handles layout without sorting imports or `package.json` keys.

Run `pnpm format -- <paths>` to format specific files and
`pnpm format:check -- <paths>` to check them. The migration does not reformat
existing sources in bulk.
