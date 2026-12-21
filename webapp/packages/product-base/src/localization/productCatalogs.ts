/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { compileMessageOrThrow } from '@lingui/message-utils/compileMessage';
import { build } from 'esbuild';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { Plugin, ViteDevServer } from 'vite';

const catalogId = 'virtual:cloudbeaver-catalog';
const localePrefix = catalogId + '/';

// Evaluate the product's existing composition with module imports replaced by their
// package directories. Feature code and its browser-only dependencies never run here.
async function productDirectories(root: string) {
  const result = await build({
    absWorkingDir: root,
    stdin: { contents: "import './index.ts'; export { modules as default } from '@cloudbeaver/core-bootstrap';", resolveDir: root },
    bundle: true,
    write: false,
    metafile: true,
    format: 'esm',
    plugins: [
      {
        name: 'catalog-composition',
        setup(builder) {
          builder.onResolve({ filter: /^@cloudbeaver\/core-bootstrap$/ }, () => ({ path: 'bootstrap', namespace: 'catalog-bootstrap' }));
          builder.onLoad({ filter: /.*/, namespace: 'catalog-bootstrap' }, () => ({
            contents: 'export const modules = []; export function bootstrap(entries) { modules.push(...entries) }',
          }));

          builder.onResolve({ filter: /\/module(?:\.js)?$/ }, args => {
            const file = createRequire(args.importer).resolve(args.path);
            return { path: path.resolve(path.dirname(file), '../src/locales'), namespace: 'catalog-directory' };
          });

          builder.onLoad({ filter: /.*/, namespace: 'catalog-directory' }, args => ({ contents: 'export default ' + JSON.stringify(args.path) }));
        },
      },
    ],
  });

  const { default: directories } = await import('data:text/javascript;base64,' + Buffer.from(result.outputFiles[0]!.contents).toString('base64'));

  return {
    directories: [...new Set<string>(directories)],
    inputs: Object.keys(result.metafile.inputs)
      .filter(file => !file.includes(':') && file !== '<stdin>')
      .map(file => path.resolve(root, file)),
  };
}

function readDictionary(file: string): Record<string, string> {
  return JSON.parse(readFileSync(file, 'utf8'));
}

export function productCatalogs(): Plugin {
  let root: string;
  let server: ViteDevServer | undefined;
  const watched = new Set<string>();
  let composition: ReturnType<typeof productDirectories> | undefined;

  return {
    name: 'cloudbeaver-product-catalogs',
    enforce: 'pre',
    configResolved(config) {
      root = config.root;
    },
    configureServer(devServer) {
      server = devServer;

      function refresh(file: string) {
        if (!watched.has(file) && !watched.has(path.dirname(file))) {
          return;
        }

        composition = undefined;

        for (const module of devServer.moduleGraph.idToModuleMap.values()) {
          if (module.id?.startsWith('\0' + catalogId)) {
            devServer.moduleGraph.invalidateModule(module);
          }
        }

        devServer.ws.send({ type: 'full-reload' });
      }

      devServer.watcher.on('add', refresh).on('unlink', refresh).on('change', refresh);
    },
    resolveId(id) {
      if (id === '#cloudbeaver-product-catalog') {
        return '\0' + catalogId;
      }

      if (id.startsWith(localePrefix)) {
        return '\0' + id;
      }

      return null;
    },
    async load(id) {
      if (!id.startsWith('\0' + catalogId)) {
        return null;
      }

      const { directories, inputs } = await (composition ??= productDirectories(root));

      for (const file of [...inputs, ...directories]) {
        if (server) {
          if (!watched.has(file)) {
            server.watcher.add(file);
          }

          watched.add(file);
        } else {
          this.addWatchFile(file);
        }
      }

      const catalogDirectories = directories.filter(directory => existsSync(path.join(directory, 'en.json')));

      if (id === '\0' + catalogId) {
        const languages = new Set<string>();

        for (const directory of catalogDirectories) {
          for (const file of readdirSync(directory)) {
            if (file.endsWith('.json')) {
              languages.add(file.slice(0, -5));
            }
          }
        }

        const loaders = [...languages].sort().map(locale => JSON.stringify(locale) + ': () => import(' + JSON.stringify(localePrefix + locale) + ')');

        return (
          'const loaders = {' +
          loaders.join(',') +
          '}; export async function loadCatalog(locale) { return (await (loaders[locale] ?? loaders.en)()).default; }'
        );
      }

      const locale = id.slice(1 + localePrefix.length);
      const english = Object.create(null) as Record<string, string>;
      const translated = Object.create(null) as Record<string, string>;

      for (const directory of catalogDirectories) {
        const source = path.join(directory, 'en.json');
        const target = path.join(directory, locale + '.json');

        if (!server) {
          this.addWatchFile(source);
          this.addWatchFile(target);
        }

        const defaults = readDictionary(source);
        Object.assign(english, defaults);
        Object.assign(translated, target !== source && existsSync(target) ? readDictionary(target) : defaults);
      }

      const messages = { ...english, ...translated };

      function expand(key: string, ancestors: string[]): string {
        if (ancestors.includes(key)) {
          throw new Error('Circular translation alias: ' + [...ancestors, key].join(' -> '));
        }

        return (messages[key] ?? key).replace(/\{alias:(\w+)\}/g, (_, alias: string) => expand(alias, [...ancestors, key]));
      }

      const compiled = Object.fromEntries(
        Object.keys(messages).map(key => {
          try {
            return [key, compileMessageOrThrow(expand(key, []))];
          } catch (cause) {
            throw new Error(`Cannot compile message "${key}" for locale "${locale}"`, { cause });
          }
        }),
      );

      return 'export default JSON.parse(' + JSON.stringify(JSON.stringify(compiled)) + ');';
    },
    watchChange() {
      composition = undefined;
    },
  };
}
