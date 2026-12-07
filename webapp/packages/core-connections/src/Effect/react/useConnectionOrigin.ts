/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';

import type { IConnectionInfoParams } from '../../CONNECTION_INFO_PARAM_SCHEMA.js';
import { type ConnectionInfoOrigin, connectionOriginQuery } from '../state/connectionOriginQuery.js';
import type { ConnectionMetadataReader } from '../state/makeConnectionMetadataQuery.js';
import { useConnectionMetadata, useConnectionMetadataInSession } from './useConnectionMetadata.js';

export function useConnectionOrigin(key: IConnectionInfoParams | null): ConnectionInfoOrigin | undefined {
  return useConnectionMetadata(connectionOriginQuery, key);
}

export function useConnectionOriginWith(reader: ConnectionMetadataReader, key: IConnectionInfoParams | null): ConnectionInfoOrigin | undefined {
  return useConnectionMetadataInSession(useEffectSession(), connectionOriginQuery, key, reader);
}
