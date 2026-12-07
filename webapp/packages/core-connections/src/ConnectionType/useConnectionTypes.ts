/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useAtomValue, useAtomSuspense } from '@effect/atom-react';
import { useCallback } from 'react';

import { useService } from '@cloudbeaver/core-di';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { ThemeService } from '@cloudbeaver/core-theming';
import { LoadingError } from '@cloudbeaver/core-utils';
import { Cause } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';

import { ConnectionInfoResource } from '../ConnectionInfoResource.js';
import { type ConnectionType, connectionTypeColor } from './ConnectionType.js';
import { type ConnectionTypeCatalog, type ConnectionTypeResult, emptyConnectionTypes } from './ConnectionTypeCatalog.js';
import { connectionTypeCatalogFor } from './connectionTypeCatalogFor.js';

const emptyResult: Atom.Atom<ConnectionTypeResult> = Atom.make(AsyncResult.success(emptyConnectionTypes));
const emptySnapshot = Atom.make(emptyConnectionTypes);

export function useConnectionTypeCatalog(): ConnectionTypeCatalog | null {
  const session = useEffectSession();
  const connectionInfoResource = useService(ConnectionInfoResource);

  return session?.active ? connectionTypeCatalogFor(session, connectionInfoResource) : null;
}

export function useConnectionTypes(): ReadonlyMap<string, ConnectionType> {
  const catalog = useConnectionTypeCatalog();
  const result = useAtomSuspense(catalog?.query ?? emptyResult, { includeFailure: true });

  if (result._tag === 'Failure') {
    reportFailure(catalog, result);

    return AsyncResult.getOrElse(result, () => emptyConnectionTypes);
  }

  return result.value;
}

export function usePreloadConnectionTypes(): void {
  const catalog = useConnectionTypeCatalog();
  const result = useAtomValue(catalog?.query ?? emptyResult);

  reportFailure(catalog, result);
}

function reportFailure(catalog: ConnectionTypeCatalog | null, result: ConnectionTypeResult): void {
  if (catalog?.session.active && result._tag === 'Failure' && result.previousSuccess._tag === 'None') {
    throw new LoadingError(
      () => {
        void catalog.read(true).catch(() => {});
      },
      undefined,
      { cause: Cause.squash(result.cause) },
    );
  }
}

export function useConnectionType(id: string | undefined): ConnectionType | undefined {
  const catalog = useConnectionTypeCatalog();
  const select = useCallback((types: ReadonlyMap<string, ConnectionType>) => (id === undefined ? undefined : types.get(id)), [id]);

  return useAtomValue(catalog?.snapshot ?? emptySnapshot, select);
}

export function useConnectionTypeTheme(): string | undefined {
  return useService(ThemeService).currentTheme?.type;
}

export function useColorForConnectionType(id: string | undefined): string | undefined {
  const catalog = useConnectionTypeCatalog();
  const theme = useConnectionTypeTheme();
  const select = useCallback(
    (types: ReadonlyMap<string, ConnectionType>) => connectionTypeColor(id === undefined ? undefined : types.get(id), theme),
    [id, theme],
  );

  return useAtomValue(catalog?.snapshot ?? emptySnapshot, select);
}
