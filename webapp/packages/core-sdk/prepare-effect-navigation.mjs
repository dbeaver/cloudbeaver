/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';

import { navigationConfig } from './graphql.config.ts';
import { generateEffectOperations } from './prepare-effect-operations.mjs';

const cwd = fileURLToPath(new URL('./', import.meta.url));

if (!(await generateEffectOperations(navigationConfig, { cwd }))) {
  process.exitCode = 1;
}
