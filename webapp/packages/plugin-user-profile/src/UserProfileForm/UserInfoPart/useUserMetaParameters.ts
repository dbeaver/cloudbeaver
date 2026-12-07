/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { activeUserMetaParameters, emptyUserMetaParameters } from '@cloudbeaver/core-authentication';
import { activeUserSnapshot } from '@cloudbeaver/core-authentication/Effect/state/activeUserState.js';
import { useService } from '@cloudbeaver/core-di';
import { SessionExpireService } from '@cloudbeaver/core-root';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { LoadingError } from '@cloudbeaver/core-utils';
import { useAtomSuspense, useAtomValue } from '@effect/atom-react';
import { Cause, Option } from 'effect';
import { AsyncResult } from 'effect/reactivity';

export function useUserMetaParameters(): { readonly loading: boolean; readonly data: Readonly<Record<string, unknown>> } {
  const session = useEffectSession();
  const sessionExpireService = useService(SessionExpireService);
  const { fresh, user } = useAtomValue(activeUserSnapshot);
  const userId = fresh && user?.isAnonymous === false ? user.userId : undefined;
  const query =
    session?.active && !sessionExpireService.expired && userId
      ? activeUserMetaParameters(session, userId, sessionExpireService)
      : emptyUserMetaParameters;

  const result = useAtomSuspense(query, { includeFailure: true });

  if (session?.active && !sessionExpireService.expired && result._tag === 'Failure' && !result.waiting && !Cause.hasInterruptsOnly(result.cause)) {
    throw new LoadingError(
      () => {
        if (session.active && !sessionExpireService.expired) {
          const { fresh, user } = session.registry.get(activeUserSnapshot);

          if (fresh && user?.isAnonymous === false && user.userId === userId && session.registry.get(query) === result) {
            session.registry.refresh(query);
          }
        }
      },
      undefined,
      { cause: Cause.squash(result.cause) },
    );
  }

  return { loading: result.waiting, data: Option.getOrElse(AsyncResult.value(result), () => ({})) };
}
