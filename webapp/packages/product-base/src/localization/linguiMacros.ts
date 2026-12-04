/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { transform } from '@lingui/native-tools';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { transformWithOxc, type Plugin } from 'vite';

export function linguiMacros(): Plugin {
  return {
    name: 'cloudbeaver-lingui-macros',
    enforce: 'pre',
    async transform(code, id) {
      if (!/from\s*['"]@lingui\/(?:core|react)\/macro['"]/.test(code)) {
        return null;
      }

      // tsc has already lowered JSX in workspace lib/*.js. Its source map
      // points to the original TSX needed by the Lingui JSX transform.
      let source = id.split('?')[0]!;

      if (source.endsWith('.js') && source.includes('/lib/')) {
        const map = JSON.parse(await readFile(source + '.map', 'utf8'));
        source = path.resolve(path.dirname(source), map.sourceRoot || '.', map.sources[0]);
        this.addWatchFile(source);
        code = await readFile(source, 'utf8');
      }

      const result = await transform(code, source, { sourceMaps: 'inline' });

      return transformWithOxc(result.code, source, { lang: 'jsx', jsx: { runtime: 'automatic' }, target: 'esnext' });
    },
  };
}
