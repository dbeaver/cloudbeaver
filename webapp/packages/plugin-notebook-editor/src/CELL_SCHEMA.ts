/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { schema } from '@cloudbeaver/core-utils';

export const CELL_SCHEMA = schema.looseObject({
  cell_type: schema.string(),
  source: schema.union([schema.string(), schema.array(schema.string())]),
  metadata: schema.looseObject({ language: schema.unknown().optional() }).nullish(),
});

export type JupyterCell = schema.infer<typeof CELL_SCHEMA>;
