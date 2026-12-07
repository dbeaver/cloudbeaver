/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';

import type { IConnectionInfoParams } from '../../CONNECTION_INFO_PARAM_SCHEMA.js';
import { type ConnectionInfoAuthProperties, connectionAuthPropertiesQuery } from '../state/connectionAuthPropertiesQuery.js';
import type { ConnectionMetadataReader } from '../state/makeConnectionMetadataQuery.js';
import { useConnectionMetadata, useConnectionMetadataInSession } from './useConnectionMetadata.js';

export function useConnectionAuthProperties(key: IConnectionInfoParams | null): ConnectionInfoAuthProperties | undefined {
  return useConnectionMetadata(connectionAuthPropertiesQuery, key);
}

export function useConnectionAuthPropertiesWith(
  reader: ConnectionMetadataReader,
  key: IConnectionInfoParams | null,
): ConnectionInfoAuthProperties | undefined {
  return useConnectionMetadataInSession(useEffectSession(), connectionAuthPropertiesQuery, key, reader);
}
