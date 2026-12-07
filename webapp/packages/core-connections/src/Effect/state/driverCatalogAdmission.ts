/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { UserInfoResource } from '@cloudbeaver/core-authentication';
import { activeUserRecord, activeUserSnapshot } from '@cloudbeaver/core-authentication/Effect/state/activeUserState.js';
import { serverSessionState } from '@cloudbeaver/core-root';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { serverConfigurationState } from '@cloudbeaver/core-root/ServerConfiguration/state/serverConfigurationState.js';
import { Effect } from 'effect';
import { Atom, AtomRegistry } from 'effect/reactivity';

import type { DriverCatalogInputs } from './DriverCatalogInputs.js';
import { DriverCatalogStateError } from './errors/DriverCatalogStateError.js';

export const driverCatalogUserRevision = Atom.map(activeUserRecord, record => record.revision);

export function driverCatalogAdmission(
  session: EffectSession,
  user: Pick<UserInfoResource, 'load' | 'captureSessionAdmission'>,
  isCurrent: () => boolean,
): DriverCatalogInputs {
  const { registry } = session;
  const unavailable = (reason: DriverCatalogStateError['reason']) => new DriverCatalogStateError({ sessionIncarnation: session.incarnation, reason });
  const check = (run: () => void) => Effect.try({ try: run, catch: asError });

  return {
    admit: (refresh = false, assertCurrent = () => {}) =>
      Effect.gen(function* admitDriverCatalogAccess() {
        if (!isCurrent()) {
          return yield* unavailable('Retired');
        }

        const configuration = registry.get(serverConfigurationState);
        const serverSession = registry.get(serverSessionState);

        if (!configuration || !serverSession) {
          return yield* unavailable('MissingInputs');
        }

        const currentUserSession = user.captureSessionAdmission();
        const configurationRevision = registry.get(configuration.revision);
        const permissionRevision = registry.get(serverSession.permissions.revision);
        const userRevision = registry.get(driverCatalogUserRevision);
        const confirm = () => {
          assertCurrent();

          if (!isCurrent() || !currentUserSession()) {
            throw unavailable('Retired');
          }

          if (
            registry.get(serverConfigurationState) !== configuration ||
            registry.get(configuration.revision) !== configurationRevision ||
            registry.get(serverSessionState) !== serverSession ||
            registry.get(serverSession.permissions.revision) !== permissionRevision ||
            registry.get(driverCatalogUserRevision) !== userRevision
          ) {
            throw unavailable('Invalidated');
          }
        };

        yield* check(confirm);
        const activeUser = yield* Effect.exit(
          Effect.tryPromise({ try: () => user.load(refresh && registry.get(activeUserSnapshot).failed), catch: asError }),
        );

        yield* check(confirm);
        yield* activeUser;

        const refreshConfiguration = refresh && registry.get(configuration.query)._tag === 'Failure';
        const configurationResult = yield* Effect.exit(refreshConfiguration ? configuration.refreshSnapshot : configuration.readSnapshot);
        yield* check(confirm);
        yield* configurationResult;

        const enter = () => {
          confirm();
          const config = registry.get(configuration.query);
          const identity = registry.get(activeUserSnapshot);

          if (config._tag !== 'Success' || config.waiting || !identity.fresh) {
            throw unavailable('Invalidated');
          }

          if (!config.value.configurationMode && !identity.user) {
            throw unavailable('AuthenticationRequired');
          }
        };

        yield* check(enter);

        return enter;
      }).pipe(Effect.provideService(AtomRegistry.AtomRegistry, registry)),
  };
}

function asError(cause: unknown): Error {
  return cause instanceof Error ? cause : new Error(String(cause), { cause });
}
