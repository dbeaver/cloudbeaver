/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ErrorContext } from '@cloudbeaver/core-blocks';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import type { DatabaseDriver } from '@cloudbeaver/core-sdk/effect/connections';
import { LoadingError } from '@cloudbeaver/core-utils';
import { RegistryContext, useAtomSuspense, useAtomValue } from '@effect/atom-react';
import { Cause } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';
import { useContext, useEffect, useMemo } from 'react';

import { driverCatalogPresentation, type DriverCatalogPresentation } from '../compatibility/driverCatalogPresentation.js';
import { driverCatalogDemand } from '../state/driverCatalogDemand.js';
import { driverCatalogState } from '../state/driverCatalogState.js';

const emptyCatalog = Atom.make(null);
const emptyRead = Atom.make(AsyncResult.success(undefined));
const emptyList = Atom.make<readonly DatabaseDriver[]>(Object.freeze([]));
const emptyEpoch = Atom.make(0);
const noNewDrivers: DriverCatalogPresentation['drivers'] = new Map();
const alwaysCurrent = () => true;

export function useDriverCatalogNewFlags(): DriverCatalogPresentation['drivers'] {
  const session = useEffectSession();
  const catalog = useAtomValue(driverCatalogState);
  const epoch = useAtomValue(catalog?.clearRevision ?? emptyEpoch);
  const flags = useAtomValue(driverCatalogPresentation);

  return session?.active && catalog && flags.clearEpoch === epoch ? flags.drivers : noNewDrivers;
}

export function useDriverCatalogList(): readonly DatabaseDriver[] {
  return useDriverCatalogListForSession(useEffectSession());
}

export function useDriverCatalogListForSession(session: EffectSession | null, isCurrent: () => boolean = alwaysCurrent): readonly DatabaseDriver[] {
  const entry = useDriverListDemand(session, isCurrent);
  const result = useAtomValue(entry?.read ?? emptyRead);
  const drivers = useAtomValue(entry?.catalog.listedDrivers ?? emptyList);
  const epoch = useAtomValue(entry?.catalog.clearRevision ?? emptyEpoch);
  const errors = useContext(ErrorContext);

  const error = useMemo(
    () =>
      entry && result._tag === 'Failure' && !result.waiting && !Cause.hasInterruptsOnly(result.cause)
        ? new LoadingError(
            () => {
              if (isCurrent()) {
                entry.retry(epoch);
              }
            },
            undefined,
            { cause: Cause.squash(result.cause) },
          )
        : undefined,
    [entry, epoch, isCurrent, result],
  );

  useEffect(() => {
    if (error && session?.active && isCurrent()) {
      errors?.catch(error);
    }
  }, [error, errors, isCurrent, session]);

  return drivers;
}

export function useRequiredDriverCatalogList(): readonly DatabaseDriver[] {
  return useRequiredDriverCatalogListForSession(useEffectSession());
}

export function useRequiredDriverCatalogListForSession(
  session: EffectSession | null,
  isCurrent: () => boolean = alwaysCurrent,
): readonly DatabaseDriver[] {
  const entry = useDriverListDemand(session, isCurrent);
  const drivers = useAtomValue(entry?.catalog.listedDrivers ?? emptyList);
  const result = useAtomSuspense(entry?.required ?? emptyRead, { includeFailure: true, suspendOnWaiting: true });

  if (entry && result._tag === 'Failure' && !Cause.hasInterruptsOnly(result.cause)) {
    const cause = Cause.squash(result.cause);
    throw new LoadingError(entry.captureRetry(result, isCurrent), cause instanceof Error ? cause.message : undefined, { cause });
  }

  return drivers;
}

function useDriverListDemand(session: EffectSession | null, isCurrent: () => boolean) {
  const registry = useContext(RegistryContext);
  const admitted = session?.active && registry === session.registry && isCurrent();
  const catalog = useAtomValue(admitted ? driverCatalogState : emptyCatalog);

  return admitted && catalog ? driverCatalogDemand(session, catalog, {}) : undefined;
}
