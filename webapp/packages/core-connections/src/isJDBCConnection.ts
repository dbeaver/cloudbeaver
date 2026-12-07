/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2025 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { DBDriverCompatibility } from './Effect/compatibility/types/DriverCompatibility.js';
import type { ConnectionInfoCustomOptions } from './Effect/compatibility/readConnectionCustomOptions.js';

export function isJDBCConnection(driver?: Pick<DBDriverCompatibility, 'sampleURL'>, connection?: ConnectionInfoCustomOptions): boolean {
  return connection?.useUrl || !driver?.sampleURL || false;
}
