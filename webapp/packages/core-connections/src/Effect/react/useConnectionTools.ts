/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useAtomSuspense } from '@effect/atom-react';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { LoadingError } from '@cloudbeaver/core-utils';
import { Cause, Effect } from 'effect';

import type { IConnectionInfoParams } from '../../CONNECTION_INFO_PARAM_SCHEMA.js';
import { type ConnectionTools, connectionToolsQuery, missingConnectionTools } from '../state/connectionToolsQuery.js';

export function useConnectionTools(key: IConnectionInfoParams | null): ConnectionTools | null {
  const session = useEffectSession();
  const query = session?.active && key ? connectionToolsQuery(session, key) : undefined;
  const result = useAtomSuspense(query?.demanded ?? missingConnectionTools, { includeFailure: true, suspendOnWaiting: true });

  if (result._tag === 'Failure') {
    throw new LoadingError(() => query && void Effect.runPromiseExit(query.retry(result)), undefined, { cause: Cause.squash(result.cause) });
  }

  return result.value;
}
