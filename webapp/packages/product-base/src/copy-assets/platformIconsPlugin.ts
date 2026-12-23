/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Window } from 'happy-dom';
import { createHash } from 'node:crypto';
import { existsSync, globSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';

import { colorizePlatformIcon } from './colorizePlatformIcon.js';

function isPlatformIcon(file: string): boolean {
  if (file === 'org.jkiss.dbeaver.model/icons/connection/database_icon.svg') {
    return true;
  }

  return /^(?:org\.jkiss\.dbeaver|com\.dbeaver)\.[\w.-]+\/icons\/[\w./-]+\.svg$/i.test(file) && !/(?:logo|icon)[^/]*$/i.test(file);
}

function* readPlatformIcons(root: string, window: Window) {
  if (!existsSync(root)) {
    return;
  }

  for (const file of globSync('*/icons/**/*.svg', { cwd: root }).sort()) {
    const key = file.split(path.sep).join('/');

    if (!isPlatformIcon(key)) {
      continue;
    }

    const name = path.join(root, file);
    const svg = colorizePlatformIcon(window, readFileSync(name, 'utf8'));

    if (!svg) {
      continue;
    }

    // CBImageServlet only falls back from PNG to SVG when neither PNG size exists.
    const stem = name.slice(0, -4);
    const hasPng = existsSync(stem + '.png') || existsSync(stem + '@2x.png');

    yield { key: hasPng ? key : key.slice(0, -4), svg };
  }
}

export function platformIconsPlugin(directories: string[]): Plugin {
  const home = process.env['DBEAVER_DEV_HOME'] || path.resolve('../../../..');
  const assets = new Map<string, string>();

  return {
    name: 'platform-icons',
    async config() {
      const icons: Record<string, string> = {};
      const window = new Window({ settings: { disableJavaScriptEvaluation: true, disableJavaScriptFileLoading: true, disableCSSFileLoading: true } });

      try {
        for (const directory of directories) {
          for (const { key, svg } of readPlatformIcons(path.resolve(home, directory), window)) {
            const hash = createHash('sha256').update(svg).digest('hex').slice(0, 16);
            const url = `icons/platform/${hash}.svg`;
            assets.set(url, svg);
            icons[key] = url;
          }
        }
      } finally {
        await window.happyDOM.close();
      }

      return { define: { _PLATFORM_ICONS_: JSON.stringify(icons) } };
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const url = new URL(request.url ?? '/', 'http://localhost');
        const svg = assets.get(url.pathname.slice(1));

        if (!svg) {
          next();
          return;
        }

        response.setHeader('Content-Type', 'image/svg+xml');
        response.end(svg);
      });
    },
    generateBundle() {
      for (const [fileName, source] of assets) {
        this.emitFile({ type: 'asset', fileName, source });
      }
    },
  };
}
