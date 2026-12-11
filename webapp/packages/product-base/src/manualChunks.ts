/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createHash } from 'node:crypto';
import { basename, extname, relative, resolve } from 'node:path';
import { normalizePath, type Plugin, type Rolldown } from 'vite';

const catalogModule = '\0virtual:cloudbeaver-catalog';
const catalogPrefix = `${catalogModule}/`;
const minFeatureSize = 192 * 1024;
const maxJavaScriptAssets = 30;

export function manualChunks(): Plugin {
  let entries: { main: string; auxiliary: string[]; cwd: string } | undefined;
  let graph: ReturnType<typeof analyzeImports> | undefined;

  function getApplicationGraph(context: Rolldown.ChunkingContext) {
    if (!graph && entries) {
      graph = analyzeImports(context, entries.main, entries.auxiliary, entries.cwd);
    }

    return graph;
  }

  return {
    name: 'manual-chunks',
    apply: 'build',
    enforce: 'pre',
    async buildStart({ input, cwd }) {
      graph = undefined;
      entries = undefined;

      if (Array.isArray(input) || !input['main']) {
        return;
      }

      const { main, ...auxiliary } = input;
      const resolveEntry = async (entry: string) => {
        const path = resolve(cwd, entry);
        return (await this.resolve(path, undefined, { isEntry: true }))?.id ?? normalizePath(path);
      };

      const [mainId, auxiliaryIds] = await Promise.all([resolveEntry(main), Promise.all(Object.values(auxiliary).map(resolveEntry))]);
      entries = { main: mainId, auxiliary: auxiliaryIds, cwd };
    },
    config() {
      return {
        build: {
          rolldownOptions: {
            output: {
              codeSplitting: {
                includeDependenciesRecursively: false,
                groups: [
                  {
                    debugName: 'messages',
                    name(id, context) {
                      return id.startsWith(catalogPrefix) && getApplicationGraph(context)?.modules.has(id)
                        ? `messages/${id.slice(catalogPrefix.length)}`
                        : null;
                    },
                    priority: 3,
                  },
                  {
                    debugName: 'initial',
                    name(id, context) {
                      const name = getApplicationGraph(context)?.modules.has(id) ? getPackageGroup(id) : null;
                      return name === 'dbeaver' ? 'core' : name;
                    },
                    tags: ['$initial'],
                    priority: 2,
                  },
                  {
                    debugName: 'features',
                    name(id, context) {
                      return getApplicationGraph(context)?.features.get(id) ?? null;
                    },
                    priority: 1,
                    minSize: minFeatureSize,
                  },
                  {
                    debugName: 'async',
                    name(id, context) {
                      const name = getApplicationGraph(context)?.modules.has(id) ? getPackageGroup(id) : null;

                      if (name === 'plugins' || name === 'vendor') {
                        return `${name}-async`;
                      }

                      return name ? 'shared-async' : null;
                    },
                  },
                ],
              },
            },
          },
        },
      };
    },
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        if (!entries) {
          return;
        }

        const count = Object.keys(bundle).filter(file => file.endsWith('.js')).length;

        if (count > maxJavaScriptAssets) {
          this.error(`The app build emitted ${count} JavaScript files; the limit is ${maxJavaScriptAssets}.`);
        }
      },
    },
  };
}

function analyzeImports(context: Rolldown.ChunkingContext, main: string, auxiliary: string[], root: string) {
  const initial = collectImports(context, [main], false);
  const modules = collectImports(context, [main], true);
  const auxiliaryModules = collectImports(context, auxiliary, true);
  const features = new Map<string, string | null>();

  // Let Rolldown split secondary entries and any code they share with the app.
  for (const id of auxiliaryModules) {
    modules.delete(id);
  }

  // Keep large lazy features together when their imports belong to a single dynamic entry.
  for (const entry of modules) {
    if (initial.has(entry) || !context.getModuleInfo(entry)?.dynamicImporters.length) {
      continue;
    }

    const label = basename(entry, extname(entry)).replace(/[^a-zA-Z0-9_-]/g, '-');
    const key = createHash('sha256')
      .update(normalizePath(relative(root, entry)))
      .digest('hex')
      .slice(0, 8);

    const name = `feature-${label}-${key}`;

    for (const id of collectImports(context, [entry], false)) {
      if (modules.has(id) && !initial.has(id) && getPackageGroup(id)) {
        features.set(id, features.has(id) ? null : name);
      }
    }
  }

  return { modules, features };
}

function collectImports(context: Rolldown.ChunkingContext, roots: string[], followDynamic: boolean): Set<string> {
  const visited = new Set<string>();
  const pending = [...roots];

  for (const id of pending) {
    if (visited.has(id)) {
      continue;
    }

    visited.add(id);
    const info = context.getModuleInfo(id);

    if (info) {
      pending.push(...info.importedIds);

      if (followDynamic) {
        pending.push(...info.dynamicallyImportedIds);
      }
    }
  }

  return visited;
}

function getPackageGroup(id: string): string | null {
  if (id === catalogModule) {
    return 'core';
  }

  const path = id.replaceAll('\\', '/');

  if (path.includes('/packages/core-')) {
    return 'core';
  }

  if (path.includes('/packages/plugin-')) {
    return 'plugins';
  }

  if (path.includes('/packages/product-')) {
    return 'products';
  }

  if (path.includes('/@dbeaver/')) {
    return 'dbeaver';
  }

  if (path.includes('/node_modules/')) {
    return 'vendor';
  }

  return null;
}
