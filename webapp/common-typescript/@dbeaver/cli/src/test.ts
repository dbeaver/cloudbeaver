#!/usr/bin/env node
/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { startVitest, parseCLI, type VitestRunMode } from 'vitest/node';

process.title = 'test';

if (process.env['VITEST'] == null) {
  process.env['VITEST'] = 'test';
}

const { filter, options } = parseCLI(['vitest', ...process.argv.slice(2)]);
const root = resolve(options.root ?? process.cwd());

const vitest = await startVitest((process.env['VITEST'] as VitestRunMode) || 'test', filter, {
  ...options,
  root,
  config: options.config ?? findConfig(root),
});

await vitest.close();

function findConfig(directory: string): string | undefined {
  // Vitest 5 only searches the current directory. Package tests also use the shared workspace config.
  for (const name of ['vitest.config.ts', 'vite.config.ts']) {
    const file = join(directory, name);
    if (existsSync(file)) {
      return file;
    }
  }

  const parent = dirname(directory);
  return parent === directory ? undefined : findConfig(parent);
}
