/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { RoleCatalogKind } from '@cloudbeaver/core-authentication/Effect/domain/AdminRoles.js';
import { adminRoleCatalog, readAdminRoles } from '@cloudbeaver/core-authentication/Effect/state/adminRoleCatalog.js';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { LoadingError } from '@cloudbeaver/core-utils';
import { useAtomValue } from '@effect/atom-react';
import { Cause } from 'effect';
import { useEffect, useMemo } from 'react';

const empty: readonly string[] = [];

export function useAdminRoleList(kind: RoleCatalogKind, active = true): () => readonly string[] {
  const session = useEffectSession();
  const query = adminRoleCatalog(kind);
  const snapshot = useAtomValue(query);
  const failure = useMemo(() => {
    const result = snapshot.result;

    if (!active || !session?.active || result._tag !== 'Failure' || result.waiting) {
      return null;
    }

    return new LoadingError(
      () => {
        if (session.active && session.registry.get(query).result === result) {
          void readAdminRoles(session, kind, true).catch(() => {});
        }
      },
      undefined,
      { cause: Cause.squash(result.cause) },
    );
  }, [active, kind, query, session, snapshot.result]);

  useEffect(() => {
    if (active && session?.active && snapshot.needsRead && !snapshot.loading) {
      void readAdminRoles(session, kind).catch(() => {});
    }
  }, [active, kind, session, snapshot]);

  return () => {
    if (!session?.active) {
      return empty;
    }

    if (failure) {
      throw failure;
    }

    if (active && (snapshot.needsRead || snapshot.loading)) {
      throw readAdminRoles(session, kind).catch(() => {});
    }

    return snapshot.roles;
  };
}
