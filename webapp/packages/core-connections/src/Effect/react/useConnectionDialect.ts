/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useAtomRefresh, useAtomSuspense, useAtomValue } from '@effect/atom-react';
import { useService } from '@cloudbeaver/core-di';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { LoadingError } from '@cloudbeaver/core-utils';
import { Cause, Option } from 'effect';
import { AsyncResult } from 'effect/reactivity';

import type { IConnectionInfoParams } from '../../CONNECTION_INFO_PARAM_SCHEMA.js';
import { ConnectionInfoResource } from '../../ConnectionInfoResource.js';
import { type ConnectionDialect, connectionDialectQuery, type ConnectionDialectReader } from '../state/connectionDialectQuery.js';

function useQuery(key: IConnectionInfoParams | null | undefined) {
  const session = useEffectSession();
  const connectionInfoResource = useService(ConnectionInfoResource);

  return connectionDialectQuery(session, connectionInfoResource, key);
}

export function useConnectionDialect(key: IConnectionInfoParams | null | undefined): ConnectionDialect | undefined {
  return useDialectSuspense(useQuery(key));
}

export function useConnectionDialectWithReader(
  key: IConnectionInfoParams | null | undefined,
  connections: ConnectionDialectReader,
): ConnectionDialect | undefined {
  const session = useEffectSession();

  return useDialectSuspense(connectionDialectQuery(session, connections, key));
}

function useDialectSuspense(query: ReturnType<typeof connectionDialectQuery>): ConnectionDialect | undefined {
  const refresh = useAtomRefresh(query);
  const result = useAtomSuspense(query, { includeFailure: true });

  if (result._tag === 'Failure') {
    throw new LoadingError(refresh, undefined, { cause: Cause.squash(result.cause) });
  }

  return result.value;
}

export function useConnectionDialectValue(key: IConnectionInfoParams | null | undefined): ConnectionDialect | undefined {
  return useDialectValue(useQuery(key));
}

export function useConnectionDialectValueWithReader(
  key: IConnectionInfoParams | null | undefined,
  connections: ConnectionDialectReader,
): ConnectionDialect | undefined {
  const session = useEffectSession();

  return useDialectValue(connectionDialectQuery(session, connections, key));
}

function useDialectValue(query: ReturnType<typeof connectionDialectQuery>): ConnectionDialect | undefined {
  const result = useAtomValue(query);

  return Option.getOrUndefined(AsyncResult.value(result));
}
