/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { PluginOption } from 'vite';

const localeModule = /[/\\]packages[/\\][^/\\]+[/\\]lib[/\\]locales[/\\](\w+)\.js$/;
const gisModules = /[/\\]plugin-gis-viewer[/\\]lib[/\\](?:(?:CrsInput|GISValuePresentation|GISViewer|LeafletMap)\.|styles[/\\])/;
const gisLibraries = /[/\\]node_modules[/\\](?:leaflet|react-leaflet|@react-leaflet[/\\]core|proj4|wkt-parser|mgrs)[/\\]/;
const ssoModules = /[/\\](?:sso(?:Error)?\.(?:ts|html)(?:$|\?)|plugin-sso[/\\])/;

export const manualChunks = (): PluginOption => [
  {
    name: 'manual-chunks',
    apply: 'build',
    enforce: 'pre',
    config() {
      return {
        build: {
          rolldownOptions: {
            output: {
              codeSplitting: {
                includeDependenciesRecursively: false,
                groups: [
                  {
                    debugName: 'locales',
                    name(id) {
                      const locale = localeModule.exec(id)?.[1];
                      return locale ? `locales/${locale}` : null;
                    },
                    priority: 3,
                  },
                  {
                    name: 'gis',
                    test: id => gisModules.test(id) || gisLibraries.test(id),
                    priority: 3,
                  },
                  {
                    // Rolldown follows the full static import chain from the HTML entries.
                    debugName: 'initial',
                    name: getChunkName,
                    tags: ['$initial'],
                    priority: 2,
                  },
                  {
                    debugName: 'async',
                    name(id) {
                      const name = getChunkName(id);
                      return name ? `${name}-async` : null;
                    },
                  },
                ],
              },
            },
          },
        },
      };
    },
  },
];

function getChunkName(id: string): string | null {
  // Keep the small SSO entry points outside the application groups.
  if (ssoModules.test(id)) {
    return null;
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
