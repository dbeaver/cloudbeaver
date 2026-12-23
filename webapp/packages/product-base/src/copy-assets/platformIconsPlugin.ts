/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Window } from 'happy-dom';
import { existsSync, globSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';

import { getPlatformIconId } from '@cloudbeaver/core-utils/platform-icons';

import { colorizePlatformIcon } from './colorizePlatformIcon.js';
import { readPlatformIconPalette } from './readPlatformIconPalette.js';

function isPlatformIcon(file: string): boolean {
  const iconPath = /^(?:org\.jkiss\.dbeaver|com\.dbeaver)\.[\w.-]+\/icons\/([\w./-]+\.svg)$/.exec(file)?.[1];

  // Desktop excludes brand artwork only directly under icons/.
  return !!iconPath && (iconPath.includes('/') || !/logo|icon/.test(iconPath));
}

function* readPlatformIcons(root: string, window: Window, roleByColor: ReadonlyMap<string, string>) {
  if (!existsSync(root)) {
    return;
  }

  for (const file of globSync('*/icons/**/*.svg', { cwd: root }).sort()) {
    const key = file.split(path.sep).join('/');

    if (!isPlatformIcon(key)) {
      continue;
    }

    const name = path.join(root, file);
    // CBImageServlet only falls back from PNG to SVG when neither PNG size exists.
    const stem = name.slice(0, -4);
    const hasPng = existsSync(stem + '.png') || existsSync(stem + '@2x.png');

    const id = getPlatformIconId(hasPng ? key : key.slice(0, -4));
    const symbol = colorizePlatformIcon(window, readFileSync(name, 'utf8'), id, roleByColor);

    if (symbol) {
      yield symbol;
    }
  }
}

export function platformIconsPlugin(directories: string[]): Plugin {
  const home = process.env['DBEAVER_DEV_HOME'] || path.resolve('../../../..');
  let sprite = '';

  return {
    name: 'platform-icons',
    async config() {
      const window = new Window({ settings: { disableJavaScriptEvaluation: true, disableJavaScriptFileLoading: true, disableCSSFileLoading: true } });

      try {
        const palette = readPlatformIconPalette(window, home);

        if (!palette) {
          return;
        }

        const symbols = directories.flatMap(directory => Array.from(readPlatformIcons(path.resolve(home, directory), window, palette.roleByColor)));
        sprite = `<style>${palette.css}</style>${symbols.join('')}`;
      } finally {
        await window.happyDOM.close();
      }
    },
    transformIndexHtml(html, context) {
      if (!sprite || !context.filename.endsWith('index.html')) {
        return html;
      }

      return [
        {
          tag: 'svg',
          attrs: { id: 'dbv-platform-icons', width: '0', height: '0', 'aria-hidden': 'true', style: 'position:absolute' },
          children: sprite,
          injectTo: 'body-prepend',
        },
      ];
    },
  };
}
