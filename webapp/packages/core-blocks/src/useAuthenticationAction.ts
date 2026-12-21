/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { RegistryContext } from '@effect/atom-react';
import { useCallback, useContext, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { hasAuthToken } from '@cloudbeaver/core-authentication';
import { requireAuthProvider } from '@cloudbeaver/core-authentication/Effect/state/providerAdmission.js';
import { useEffectApplicationSessionOwner, useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { useActiveUser } from './Authentication/useActiveUser.js';

interface IAuthenticationAction {
  providerId: string;
  authorized: boolean;
  authenticating: boolean;
  auth(): Promise<void>;
}

export type Options = {
  onAuthenticate?: () => Promise<any> | void;
  onClose?: () => Promise<void> | void;
  providerId: string;
};

export function useRequireAuthProvider(): (providerId: string, configurationId?: string, current?: () => boolean) => Promise<boolean> {
  const application = useEffectApplicationSessionOwner();
  const target = useEffectSession();
  const registry = useContext(RegistryContext);
  const session = target?.active && application?.current === target && registry === target.registry ? target : null;
  const owner = useMemo(() => ({ session, application }), [session, application]);
  const lifetime = useRef<typeof owner | null>(null);
  useLayoutEffect(() => {
    lifetime.current = owner;
    return () => {
      lifetime.current = null;
    };
  }, [owner]);

  return useCallback(
    (providerId, configurationId, current) => {
      const active = () => lifetime.current === owner && owner.application?.current === owner.session && (current?.() ?? true);
      return owner.session && active() ? requireAuthProvider(owner.session, providerId, configurationId, active) : Promise.resolve(false);
    },
    [owner],
  );
}

export function useAuthenticationAction(options: Options): IAuthenticationAction {
  const requireProvider = useRequireAuthProvider();
  const { user } = useActiveUser(false);
  const session = useEffectSession();
  const { providerId } = options;
  const owner = useMemo(() => ({ session, providerId, requireProvider }), [session, providerId, requireProvider]);
  const [pending, setPending] = useState<typeof owner | null>(null);
  const authenticating = owner === pending;
  const request = useRef<object | null>(null);

  useLayoutEffect(
    () => () => {
      request.current = null;
    },
    [owner],
  );

  return {
    providerId,
    authenticating,
    authorized: !authenticating && hasAuthToken(user, providerId),
    async auth() {
      if (!session?.active || request.current) {
        return;
      }

      const current = {};
      request.current = current;
      setPending(owner);

      try {
        const result = await requireProvider(providerId, undefined, () => request.current === current);

        if (session.active && request.current === current) {
          await (result ? options.onAuthenticate?.() : options.onClose?.());
        }
      } finally {
        if (request.current === current) {
          request.current = null;
          setPending(null);
        }
      }
    },
  };
}
