/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useAtomSuspense } from '@effect/atom-react';
import { useService } from '@cloudbeaver/core-di';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { LoadingError } from '@cloudbeaver/core-utils';
import { Cause } from 'effect';

import type { IConnectionInfoParams } from '../../CONNECTION_INFO_PARAM_SCHEMA.js';
import { ConnectionInfoResource } from '../../ConnectionInfoResource.js';
import { type ConnectionTools, connectionToolsQuery, missingConnectionTools } from '../state/connectionToolsQuery.js';

export function useConnectionTools(key: IConnectionInfoParams | null): ConnectionTools | null {
  const session = useEffectSession();
  const connectionInfoResource = useService(ConnectionInfoResource);
  const query = session?.active && key ? connectionToolsQuery(session, connectionInfoResource, key) : undefined;
  const result = useAtomSuspense(query?.demanded ?? missingConnectionTools, { includeFailure: true, suspendOnWaiting: true });

  if (result._tag === 'Failure') {
    throw new LoadingError(() => void query?.refresh().catch(() => {}), undefined, { cause: Cause.squash(result.cause) });
  }

  return result.value;
}
