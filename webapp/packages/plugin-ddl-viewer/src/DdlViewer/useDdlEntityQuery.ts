/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';

import { useService } from '@cloudbeaver/core-di';
import { type SessionExpireService, useSessionExpiry } from '@cloudbeaver/core-root';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import {
  DDL_GENERATOR_ID,
  getDefaultQueryGeneratorOptions,
  SqlGenerationRequests,
  type SqlGeneratorCatalog,
  useSqlGeneratorCatalog,
  useSqlGeneratorCatalogWithExpiry,
} from '@cloudbeaver/plugin-sql-generator';

export type DdlExpirySource = Pick<SessionExpireService, 'getExpiredSnapshot' | 'subscribeExpired'>;

interface IDdlEntityQueryResult {
  readonly query: string;
  readonly loading: boolean;
}

interface QueryKey {
  readonly session: EffectSession;
  readonly nodeId: string;
  readonly generatorId: string;
  readonly fullDdl: boolean;
}

export function useDdlEntityQuery(nodeId: string, fullDdl: boolean): IDdlEntityQueryResult {
  const sqlGenerationRequests = useService(SqlGenerationRequests);
  const expired = useSessionExpiry().expired;
  const session = useEffectSession();
  const catalog = useSqlGeneratorCatalog([nodeId]);

  return useDdlQuery(sqlGenerationRequests, session, catalog, expired, nodeId, fullDdl);
}

export function useBoundDdlEntityQuery(
  nodeId: string,
  fullDdl: boolean,
  expiry: DdlExpirySource,
  sqlGenerationRequests: SqlGenerationRequests,
  generators: SqlGeneratorCatalog,
): IDdlEntityQueryResult {
  const expired = useSyncExternalStore(expiry.subscribeExpired, expiry.getExpiredSnapshot, expiry.getExpiredSnapshot);
  const session = useEffectSession();
  const catalog = useSqlGeneratorCatalogWithExpiry(generators, [nodeId], expired);

  return useDdlQuery(sqlGenerationRequests, session, catalog, expired, nodeId, fullDdl);
}

function useDdlQuery(
  sqlGenerationRequests: SqlGenerationRequests,
  session: EffectSession | null,
  { generators, loading: catalogLoading }: ReturnType<typeof useSqlGeneratorCatalog>,
  expired: boolean,
  nodeId: string,
  fullDdl: boolean,
): IDdlEntityQueryResult {
  const ddlGenerator = generators.find(generator => generator.id.toLowerCase().includes(DDL_GENERATOR_ID.toLowerCase()));
  const generatorId = ddlGenerator?.id;
  const key = useMemo(
    () => (session && !expired && generatorId !== undefined ? { session, nodeId, generatorId, fullDdl } : null),
    [session, expired, generatorId, nodeId, fullDdl],
  );

  const [settled, setSettled] = useState<{ key: QueryKey; query: string }>();

  useEffect(() => {
    if (!key?.session.active) {
      return;
    }

    let mounted = true;
    const current = () => mounted && key.session.active;

    void Promise.resolve()
      .then(() => {
        if (current()) {
          return sqlGenerationRequests.generateEntityQuery(key.generatorId, key.nodeId, {
            ...getDefaultQueryGeneratorOptions(),
            showFullDdl: key.fullDdl,
          });
        }

        return undefined;
      })
      .catch(() => undefined)
      .then(query => {
        if (current()) {
          setSettled(previous => ({ key, query: query ?? (previous && sameNode(previous.key, key) ? previous.query : '') }));
        }
      });

    return () => {
      mounted = false;
    };
  }, [key, sqlGenerationRequests]);

  return {
    query: settled && key && sameNode(settled.key, key) ? settled.query : '',
    loading: catalogLoading || (key !== null && settled?.key !== key),
  };
}

function sameNode(left: QueryKey, right: QueryKey): boolean {
  return left.session === right.session && left.nodeId === right.nodeId && left.generatorId === right.generatorId;
}
