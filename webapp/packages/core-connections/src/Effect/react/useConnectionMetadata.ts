/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useAtomSuspense } from '@effect/atom-react';
import { useService } from '@cloudbeaver/core-di';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { LoadingError } from '@cloudbeaver/core-utils';
import { Cause } from 'effect';

import type { IConnectionInfoParams } from '../../CONNECTION_INFO_PARAM_SCHEMA.js';
import { ConnectionInfoResource } from '../../ConnectionInfoResource.js';
import type { ConnectionMetadataReader, IConnectionMetadataQuery } from '../state/makeConnectionMetadataQuery.js';

export function useConnectionMetadata<A>(metadata: IConnectionMetadataQuery<A>, key: IConnectionInfoParams | null): A {
  const session = useEffectSession();
  const connectionInfoResource = useService(ConnectionInfoResource);

  return useConnectionMetadataInSession(session, metadata, key, connectionInfoResource);
}

export function useConnectionMetadataInSession<A>(
  session: EffectSession | null,
  metadata: IConnectionMetadataQuery<A>,
  key: IConnectionInfoParams | null,
  reader: ConnectionMetadataReader,
): A {
  const entry = session?.active && key ? metadata.entry(session, reader, key) : undefined;
  const result = useAtomSuspense(entry?.demand ?? metadata.empty, { includeFailure: true, suspendOnWaiting: true });

  if (result._tag === 'Failure') {
    throw new LoadingError(
      () => {
        void entry?.load(true).catch(() => {});
      },
      undefined,
      { cause: Cause.squash(result.cause) },
    );
  }

  return result.value;
}
