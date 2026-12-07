/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { UserInfoResource } from '@cloudbeaver/core-authentication';
import { ActiveUserReadSuperseded } from '@cloudbeaver/core-authentication/Effect/compatibility/readActiveUser.js';
import { activeUserSnapshot } from '@cloudbeaver/core-authentication/Effect/state/activeUserState.js';
import { useService } from '@cloudbeaver/core-di';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import type { UserInfo } from '@cloudbeaver/core-sdk';
import { LoadingError } from '@cloudbeaver/core-utils';
import { useAtomValue } from '@effect/atom-react';
import { Cause } from 'effect';
import { AsyncResult } from 'effect/reactivity';
import { useContext, useEffect, useMemo } from 'react';

import { ErrorContext } from '../ErrorContext.js';

const empty = { user: null, loaded: false, fresh: false, failed: false, loading: false, result: AsyncResult.initial<UserInfo | null, unknown>() };

export interface IActiveUserView {
  readonly user: UserInfo | null;
  readonly loading: boolean;
  readonly read: () => UserInfo | null;
}

export type ActiveUserLoad = Pick<UserInfoResource, 'load'>;

export function useActiveUser(active = true): IActiveUserView {
  const session = useEffectSession();
  const userInfoResource = useService(UserInfoResource);

  return useActiveUserInSession(session, userInfoResource, active);
}

export function useActiveUserWith(bindActiveUser: () => ActiveUserLoad, active = true): IActiveUserView {
  const session = useEffectSession();

  return useActiveUserInSession(session, bindActiveUser(), active);
}

function useActiveUserInSession(session: EffectSession | null, userInfoResource: ActiveUserLoad, active: boolean): IActiveUserView {
  const value = useAtomValue(activeUserSnapshot);
  const snapshot = session?.active ? value : empty;
  const errors = useContext(ErrorContext);
  const { result } = snapshot;
  const { failed } = snapshot;
  const failure = useMemo(() => {
    if (!active || !session?.active || !failed || result._tag !== 'Failure') {
      return null;
    }

    const cause = Cause.squash(result.cause);

    if (cause instanceof ActiveUserReadSuperseded || Cause.hasInterruptsOnly(result.cause)) {
      return null;
    }

    return new LoadingError(
      () => {
        if (session.active && session.registry.get(activeUserSnapshot).result === result) {
          void userInfoResource.load(true).catch(() => {});
        }
      },
      undefined,
      { cause },
    );
  }, [active, failed, result, session, userInfoResource]);

  useEffect(() => {
    if (active && session?.active && !snapshot.fresh && !snapshot.loading && !failed) {
      void userInfoResource.load().catch(() => {});
    }
  }, [active, failed, result, session, snapshot.fresh, snapshot.loading, userInfoResource]);

  useEffect(() => {
    if (failure && session?.active && session.registry.get(activeUserSnapshot).result === result) {
      errors?.catch(failure);
    }
  }, [errors, failure, result, session]);

  return {
    user: snapshot.user,
    loading: snapshot.loading,
    read() {
      if (failure) {
        throw failure;
      }

      if (active && session?.active && !snapshot.loaded && !failed) {
        throw Promise.resolve()
          .then(() => (session.active ? userInfoResource.load() : undefined))
          .catch(() => {});
      }

      return snapshot.user;
    },
  };
}
