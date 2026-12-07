/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';

import {
  authenticationConfig,
  connectionsConfig,
  dataTransferConfig,
  projectsConfig,
  resourceManagerConfig,
  rootConfig,
  sqlConfig,
} from './graphql.config.ts';
import { generateEffectOperations } from './prepare-effect-operations.mjs';

const cwd = fileURLToPath(new URL('./', import.meta.url));

for (const config of [authenticationConfig, projectsConfig, connectionsConfig, rootConfig, resourceManagerConfig, sqlConfig, dataTransferConfig]) {
  if (!(await generateEffectOperations(config, { cwd }))) {
    process.exitCode = 1;
  }
}
