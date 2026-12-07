/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { SqlQueryGeneratorOptions } from '@cloudbeaver/core-sdk';

export const MAX_GENERATORS_LENGTH = 15;
export const DDL_GENERATOR_ID = 'tableDDL';

export const getDefaultQueryGeneratorOptions = (): SqlQueryGeneratorOptions => ({
  useFullyQualifiedNames: true,
  compactSql: false,
  showFullDdl: false,
});
