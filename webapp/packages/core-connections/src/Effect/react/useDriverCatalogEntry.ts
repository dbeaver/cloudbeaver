/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import type { DatabaseDriver } from '@cloudbeaver/core-sdk/effect/connections';
import { LoadingError } from '@cloudbeaver/core-utils';
import { RegistryContext, useAtomSuspense, useAtomValue } from '@effect/atom-react';
import { Cause } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';
import { useContext } from 'react';

import type { DriverCatalogSelection } from '../domain/DriverCatalog.js';
import { driverCatalogDemand } from '../state/driverCatalogDemand.js';
import { driverCatalogState } from '../state/driverCatalogState.js';

const emptyView = Atom.make(undefined);
const ready = Atom.make(AsyncResult.success(undefined));
const alwaysCurrent = () => true;

export function useDriverCatalogEntry(
  driverId: string | null | undefined,
  selection?: Partial<DriverCatalogSelection>,
): { readonly driver: DatabaseDriver | undefined; readonly loading: boolean } {
  const session = useEffectSession();
  const registry = useContext(RegistryContext);
  const catalog = useAtomValue(driverCatalogState);
  const entry =
    session?.active && registry === session.registry && catalog && driverId
      ? driverCatalogDemand(session, catalog, { ...selection, driverId })
      : undefined;

  const view = useAtomValue(entry?.view ?? emptyView);
  const pending = useAtomValue(entry?.read ?? ready);
  const result = useAtomSuspense(entry?.required ?? ready, { includeFailure: true, suspendOnWaiting: true });

  if (entry && result._tag === 'Failure') {
    const cause = Cause.squash(result.cause);
    throw new LoadingError(entry.captureRetry(result, alwaysCurrent), cause instanceof Error ? cause.message : undefined, { cause });
  }

  return { driver: view?.drivers[0], loading: pending.waiting || view?.result.waiting === true };
}
