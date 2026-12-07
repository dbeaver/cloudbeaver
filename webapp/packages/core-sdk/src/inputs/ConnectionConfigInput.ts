/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ConnectionConfig as NativeConnectionConfig } from '../effect/connections/schema.generated.js';
import type { ConnectionConfig } from '../sdk.js';

type DriverDefaultField = 'port' | 'databaseName' | 'url';

export type ConnectionConfigInput = Omit<ConnectionConfig, DriverDefaultField> & {
  -readonly [K in keyof Pick<NativeConnectionConfig, DriverDefaultField>]: NativeConnectionConfig[K];
};
