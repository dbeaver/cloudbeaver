/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { IConnectionInfoParams } from '../../CONNECTION_INFO_PARAM_SCHEMA.js';
import { connectionPublicSecrets, type PublicSecretInfo } from '../state/connectionMetadataQueries.js';
import { useConnectionMetadata } from './useConnectionMetadata.js';

export function useConnectionPublicSecrets(key: IConnectionInfoParams | null): ReadonlyArray<PublicSecretInfo> {
  return useConnectionMetadata(connectionPublicSecrets, key);
}
