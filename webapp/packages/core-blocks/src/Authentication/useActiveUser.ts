/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { activeUserQuery, readActiveUser } from '@cloudbeaver/core-authentication/Effect/state/ActiveUserQuery.js';
import { ActiveUserReadSuperseded } from '@cloudbeaver/core-authentication/Effect/compatibility/readActiveUser.js';
import { activeIdentityRevision, activeUserSnapshot } from '@cloudbeaver/core-authentication/Effect/state/activeUserState.js';
import { useEffectApplicationSessionOwner, useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import type { UserInfo } from '@cloudbeaver/core-sdk';
import { LoadingError } from '@cloudbeaver/core-utils';
import { RegistryContext, useAtomValue } from '@effect/atom-react';
import { Cause, Effect } from 'effect';
import { AsyncResult } from 'effect/reactivity';
import { useCallback, useContext, useEffect, useLayoutEffect, useMemo } from 'react';

import { ErrorContext } from '../ErrorContext.js';

const empty = { user: null, loaded: false, fresh: false, failed: false, loading: false, result: AsyncResult.initial<UserInfo | null, unknown>() };

export interface IActiveUserView {
  readonly user: UserInfo | null;
  readonly loading: boolean;
  readonly read: () => UserInfo | null;
}

function useUserSession() {
  const session = useEffectSession();
  const application = useEffectApplicationSessionOwner();
  const registry = useContext(RegistryContext);

  return session?.active && application?.current === session && registry === session.registry ? session : null;
}

export function useActiveIdentityChange(onChange: () => void): void {
  const session = useUserSession();
  useLayoutEffect(() => {
    if (!session?.active) {
      return;
    }

    return session.registry.subscribe(activeIdentityRevision, () => {
      if (session.active) {
        onChange();
      }
    });
  }, [session, onChange]);
}

export function useActiveUserAdmission(feature: { readonly enabled: boolean }): () => Promise<boolean> {
  const session = useUserSession();

  return useCallback(async () => {
    if (!session?.active) {
      return false;
    }

    try {
      await Effect.runPromise(readActiveUser(session));
      return session.active && feature.enabled;
    } catch (error) {
      if (!session.active) {
        return false;
      }

      throw error;
    }
  }, [session, feature]);
}

export function useActiveUser(active = true): IActiveUserView {
  const session = useUserSession();
  const query = useAtomValue(activeUserQuery);
  const value = useAtomValue(activeUserSnapshot);
  const snapshot = session?.active ? value : empty;
  const errors = useContext(ErrorContext);
  const { result } = snapshot;
  const { failed } = snapshot;
  const failure = useMemo(() => {
    if (!active || !query || !session?.active || !failed || result._tag !== 'Failure') {
      return null;
    }

    const cause = Cause.squash(result.cause);

    if (cause instanceof ActiveUserReadSuperseded || Cause.hasInterruptsOnly(result.cause)) {
      return null;
    }

    return new LoadingError(
      () => {
        if (session.active && session.registry.get(activeUserSnapshot).result === result) {
          void Effect.runPromise(query(true)).catch(() => {});
        }
      },
      undefined,
      { cause },
    );
  }, [active, failed, result, session, query]);

  useEffect(() => {
    if (active && query && session?.active && !snapshot.fresh && !snapshot.loading && !failed) {
      void Effect.runPromise(query()).catch(() => {});
    }
  }, [active, failed, result, session, snapshot.fresh, snapshot.loading, query]);

  useEffect(() => {
    if (failure && session?.active && session.registry.get(activeUserSnapshot).result === result) {
      errors?.catch(failure);
    }
  }, [errors, failure, result, session]);

  return {
    get user() {
      return session?.active ? snapshot.user : null;
    },
    loading: snapshot.loading,
    read() {
      if (!session?.active) {
        return null;
      }

      if (failure) {
        throw failure;
      }

      if (active && query && session?.active && !snapshot.loaded && !failed) {
        throw Promise.resolve()
          .then(() => (session.active ? Effect.runPromise(query()) : undefined))
          .catch(() => {});
      }

      return snapshot.user;
    },
  };
}
