/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useAtomValue } from '@effect/atom-react';
import { useService } from '@cloudbeaver/core-di';
import { SessionExpireService } from '@cloudbeaver/core-root';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import type { SqlQueryGenerator } from '@cloudbeaver/core-sdk';
import { LoadingError } from '@cloudbeaver/core-utils';
import { Cause, Option } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';
import { useEffect } from 'react';

import { SqlGeneratorCatalog } from './SqlGeneratorCatalog.js';

const empty = Atom.make(AsyncResult.success<readonly SqlQueryGenerator[]>([]));

interface ISqlGeneratorCatalogResult {
  readonly generators: readonly SqlQueryGenerator[];
  readonly loading: boolean;
}

export function useSqlGeneratorCatalog(nodeIds: readonly string[]): ISqlGeneratorCatalogResult {
  const sqlGeneratorCatalog = useService(SqlGeneratorCatalog);
  const expired = useService(SessionExpireService).expired;

  return useCatalog(sqlGeneratorCatalog, nodeIds, expired);
}

export function useSqlGeneratorCatalogWithExpiry(nodeIds: readonly string[], expired: boolean): ISqlGeneratorCatalogResult {
  return useCatalog(useService(SqlGeneratorCatalog), nodeIds, expired);
}

function useCatalog(sqlGeneratorCatalog: SqlGeneratorCatalog, nodeIds: readonly string[], expired: boolean): ISqlGeneratorCatalogResult {
  const session = useEffectSession();
  const query = session?.active && nodeIds.length > 0 ? sqlGeneratorCatalog.query(session, nodeIds) : undefined;
  const result = useAtomValue(query?.result ?? empty);

  useEffect(() => {
    if (query && !expired) {
      void query.load().catch(() => {});
    }
  }, [expired, query]);

  if (query && result._tag === 'Failure' && !result.waiting) {
    throw new LoadingError(query.refresh, undefined, { cause: Cause.squash(result.cause) });
  }

  return {
    generators: Option.getOrElse(AsyncResult.value(result), () => []),
    loading: !expired && (result._tag === 'Initial' || result.waiting),
  };
}
