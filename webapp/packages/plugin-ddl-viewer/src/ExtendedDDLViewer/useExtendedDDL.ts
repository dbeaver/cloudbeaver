/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useAtomRefresh, useAtomSuspense } from '@effect/atom-react';
import { useService } from '@cloudbeaver/core-di';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { LoadingError } from '@cloudbeaver/core-utils';
import { Cause } from 'effect';

import { ExtendedDDLQueries } from './ExtendedDDLQueries.js';

export function useExtendedDDL(nodeId: string): string | undefined {
  const extendedDDLQueries = useService(ExtendedDDLQueries);
  const session = useEffectSession();
  const query = extendedDDLQueries.query(session, nodeId);
  const refresh = useAtomRefresh(query);
  const ddl = useAtomSuspense(query, { includeFailure: true });

  if (ddl._tag === 'Failure') {
    throw new LoadingError(refresh, undefined, { cause: Cause.squash(ddl.cause) });
  }

  return ddl.value ?? undefined;
}
