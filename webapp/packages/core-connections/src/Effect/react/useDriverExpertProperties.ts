/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useAtomSuspense } from '@effect/atom-react';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import type { IObjectPropertyInfo } from '@cloudbeaver/core-sdk';
import { LoadingError } from '@cloudbeaver/core-utils';
import { Cause } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';
import { useMemo } from 'react';

import { driverExpertPropertiesQuery } from '../state/driverExpertPropertiesQuery.js';

const empty = Atom.make(AsyncResult.success<IObjectPropertyInfo[]>([]));

export function useDriverExpertProperties(driverId: string | undefined): ReadonlyArray<IObjectPropertyInfo> {
  const session = useEffectSession();
  const query = driverId && session?.active ? driverExpertPropertiesQuery(session, driverId) : empty;
  const result = useAtomSuspense(query, { includeFailure: true, suspendOnWaiting: true });

  if (result._tag === 'Failure') {
    throw new LoadingError(
      () => {
        if (session?.active) {
          session.registry.refresh(query);
        }
      },
      undefined,
      { cause: Cause.squash(result.cause) },
    );
  }

  return useMemo(() => structuredClone(result.value), [result.value]);
}
