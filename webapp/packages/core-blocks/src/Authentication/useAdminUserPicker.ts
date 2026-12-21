/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { AdminUser } from '@cloudbeaver/core-authentication';
import { adminUserPages } from '@cloudbeaver/core-authentication/Effect/state/adminUserPages.js';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { LoadingError } from '@cloudbeaver/core-utils';
import { useAtomSuspense, useAtomValue } from '@effect/atom-react';
import { Cause } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';

const empty: AdminUser[] = [];
const inactive = Atom.make(AsyncResult.success({ users: empty, isCurrent: () => false }));
const idle = Atom.make(0);
const denied = Atom.make(null);

export function useAdminUserPicker(active = true): readonly AdminUser[] {
  const session = useEffectSession();
  const owner = active && session?.active ? adminUserPages(session) : null;
  const generation = useAtomValue(owner?.generation ?? idle);
  const access = useAtomValue(owner?.access ?? denied);
  const query = owner && access && !access.denied ? owner.page({ offset: 0, limit: 1000 }, generation) : inactive;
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

  return access?.authorized && result.value.isCurrent() ? result.value.users : empty;
}
