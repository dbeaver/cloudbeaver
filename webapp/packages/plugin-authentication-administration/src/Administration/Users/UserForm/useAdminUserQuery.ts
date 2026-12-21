/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { adminUserDetails, type AdminUserDetailOwner, type AcceptedUser } from '@cloudbeaver/core-authentication/Effect/state/adminUserDetails.js';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { LoadingError } from '@cloudbeaver/core-utils';
import { useAtomSuspense } from '@effect/atom-react';
import { Cause } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';

const inactive = Atom.make(AsyncResult.success(undefined));

export function useAdminUserQuery<A>(
  id: string | null,
  select: (owner: AdminUserDetailOwner) => (userId: string) => Atom.Atom<AsyncResult.AsyncResult<A | undefined, unknown>>,
): A | undefined {
  const session = useEffectSession();
  const details = session?.active && id ? adminUserDetails(session) : null;
  const query = details && id ? select(details)(id) : inactive;
  const result = useAtomSuspense(query, { includeFailure: true, suspendOnWaiting: true });

  if (result._tag === 'Failure') {
    throw new LoadingError(
      () => {
        if (session?.active && details && id && session.registry.get(query) === result) {
          if (session.registry.get(details.query(id))._tag === 'Failure') {
            details.invalidate(id);
          } else {
            session.registry.refresh(query);
          }
        }
      },
      undefined,
      { cause: Cause.squash(result.cause) },
    );
  }

  return session?.active ? result.value : undefined;
}

export function useAdminUserDetail(id: string | null): AcceptedUser | undefined {
  const detail = useAdminUserQuery(id, owner => owner.query);
  return detail?.isCurrent() ? detail : undefined;
}
