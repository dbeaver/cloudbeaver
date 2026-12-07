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
import { Cause } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';
import { useMemo } from 'react';

import { type DatabaseAuthModel, databaseAuthModelsQuery } from '../state/databaseAuthModelsQuery.js';

const empty = Atom.make(AsyncResult.success(new Map<string, DatabaseAuthModel>()));

export function useDatabaseAuthModel(id: string | null | undefined): DatabaseAuthModel | undefined {
  const model = useCatalog(!!id).get(id ?? '');

  return useMemo(() => model && structuredClone(model), [model]);
}

type AuthModelOption = Pick<DatabaseAuthModel, 'id' | 'displayName' | 'description' | 'requiresLocalConfiguration'>;

export function useDatabaseAuthModels(ids: readonly string[]): AuthModelOption[] {
  const catalog = useCatalog(ids.length > 0);

  return ids.flatMap(id => {
    const model = catalog.get(id);

    if (!model) {
      return [];
    }

    const { displayName, description, requiresLocalConfiguration } = model;

    return [{ id, displayName, description, requiresLocalConfiguration }];
  });
}

function useCatalog(active: boolean): ReadonlyMap<string, DatabaseAuthModel> {
  const session = useEffectSession();
  const query = active && session?.active ? databaseAuthModelsQuery(session) : empty;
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

  return result.value;
}
