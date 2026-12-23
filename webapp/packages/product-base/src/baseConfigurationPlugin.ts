/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
/// <reference types="node" />
import react from '@vitejs/plugin-react';
import { assetResolverPlugin } from '@wroud/vite-plugin-asset-resolver';
import { tscPlugin } from '@wroud/vite-plugin-tsc';
import { resolve } from 'node:path';
import type { Plugin, PluginOption } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

import { baseHtmlPlugin } from './baseHtmlPlugin.js';
import { copyAssetsPlugin, getIconSpriteAsset } from './copy-assets/copyAssetsPlugin.js';
import { getProductAssets } from './copy-assets/getAssets.js';
import { platformIconsPlugin } from './copy-assets/platformIconsPlugin.js';
import { productCatalogs } from './localization/productCatalogs.js';
import { manualChunks } from './manualChunks.js';
import tailwindcss from '@tailwindcss/vite';
import legacy from '@vitejs/plugin-legacy';

export function baseConfigurationPlugin(mode: string, packageJson: any): PluginOption {
  const isProduction = mode === 'production';
  const envServer = process.env['server'];
  const productVersion = isProduction ? withTimestamp(packageJson.version) : packageJson.version;
  const { publicDirectories, platformIconModules } = getProductAssets();
  const iconSprite = getIconSpriteAsset(publicDirectories);

  return [
    {
      ...(tscPlugin({
        tscArgs: ['-b'],
        enableOverlay: true,
        prebuild: true,
      }) as Plugin),
      // Production bundles already compile project references in `pnpm build`.
      apply: 'serve',
    },
    productCatalogs(),
    manualChunks(),
    assetResolverPlugin({}),
    baseHtmlPlugin({
      version: productVersion,
      title: packageJson.product?.name || 'CloudBeaver',
      rootUri: '/',
      iconSpriteUri: iconSprite.uri,
    }),
    copyAssetsPlugin(iconSprite, publicDirectories),
    platformIconsPlugin(platformIconModules),
    legacy({
      modernTargets: 'last 3 years, not dead',
      modernPolyfills: true,
      renderLegacyChunks: false,
    }),
    {
      name: 'base-configuration',
      enforce: 'pre',
      config(config) {
        return {
          root: 'src',
          define: {
            ...config.define,
            _VERSION_: JSON.stringify(productVersion),
            _ICON_SPRITE_URI_: JSON.stringify(iconSprite.uri),
            _DEV_: !isProduction,
          },
          server: {
            ...config.server,
            strictPort: true,
            host: 'localhost',
            port: 8080,
            origin: 'http://localhost:8080',
            cors: {
              origin: /(^https?:\/\/(?:(?:[^:]+\.)?localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$|^vscode-webview:\/\/|^vscode-file:\/\/vscode-app)/,
            },
            proxy: {
              // Event HTTP requests validate the browser's Origin against the public Host.
              '^/api/(event-ticket|events)([/?]|$)': {
                target: envServer,
                changeOrigin: false,
                secure: false,
              },
              '/api': {
                target: envServer,
                changeOrigin: true,
                secure: false,
              },
              '/auth-external': {
                target: envServer,
                changeOrigin: true,
                secure: false,
              },
              '/api/ws': {
                target: envServer?.replace('http:', 'ws:'),
                changeOrigin: true,
                ws: true,
                secure: false,
              },
            },
          },
          build: {
            outDir: '../lib',
            minify: isProduction,
            emptyOutDir: true,
            /* Imported or referenced assets that are smaller than this threshold will be inlined as base64 
            URLs to avoid extra http requests. Set to 0 to disable inlining altogether. */
            assetsInlineLimit: 0,

            rolldownOptions: {
              ...config.build?.rolldownOptions,
              input: {
                ...(config.build?.rolldownOptions?.input as Record<string, string>),
                main: resolve('src/index.html'),
                sso: resolve('src/sso.html'),
                ssoError: resolve('src/ssoError.html'),
              },
            },
          },
        };
      },
    },
    react(),
    tailwindcss(),
    isProduction
      ? [
          VitePWA({
            srcDir: '.',
            filename: 'service-worker.ts',
            strategies: 'injectManifest',
            injectRegister: false,
            manifest: false,
            injectManifest: {
              maximumFileSizeToCacheInBytes: 20 * 1024 * 1024,
              globPatterns: ['**/icons/preload/**/*.{svg,png,jpg,gif,jpeg}'],
              globIgnores: [
                '**/license.txt',
                '**/*.map',
                '**/manifest.*.js',
                '**/*.{ts,tsx}',
                '**/*.tsbuildinfo',
                '**/.DS_Store',
                '**/*.{woff,woff2,eot,ttf,otf}',
              ],
            },
          }),
        ]
      : [],
  ];
}

function withTimestamp(version: string) {
  return `${version}.${new Date().toISOString().substr(0, 19).replace('T', '').split(/[-:]+/).join('').slice(0, -2)}`;
}
