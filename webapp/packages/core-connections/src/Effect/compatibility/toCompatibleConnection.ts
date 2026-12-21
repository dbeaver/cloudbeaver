/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ResultDataFormat } from '@cloudbeaver/core-sdk';
import type { DatabaseConnection as WireConnection } from '@cloudbeaver/core-sdk/effect/connections';

import type { DatabaseConnection } from '../../DatabaseConnection.js';

export function toCompatibleConnection(connection: WireConnection): DatabaseConnection {
  return {
    ...connection,
    description: connection.description ?? undefined,
    folder: connection.folder ?? undefined,
    nodePath: connection.nodePath ?? undefined,
    features: [...connection.features],
    supportedDataFormats: connection.supportedDataFormats.map(format => format as ResultDataFormat),
  };
}
