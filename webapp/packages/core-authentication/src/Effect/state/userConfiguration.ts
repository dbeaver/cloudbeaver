/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { GraphQLRequestAdmission } from '@cloudbeaver/core-sdk/effect';
import { isObjectsEqual } from '@cloudbeaver/core-utils';
import { Data, Effect, Semaphore } from 'effect';
import { Atom } from 'effect/reactivity';

import type { UserData } from '../../IUserDataStorage.js';
import { sessionAuthentication } from '../composition/sessionAuthentication.js';
import { UserConfiguration } from '../domain/UserConfiguration.js';
import { activeUserSnapshot } from './activeUserState.js';

export class UserConfigurationSuperseded extends Data.TaggedError('UserConfigurationSuperseded')<{}> {}

const synchronization = Atom.make(get => {
  const authentication = get(sessionAuthentication);

  if (!authentication) {
    return null;
  }

  return { authentication, lane: Semaphore.makeUnsafe(1), verified: null as string | null };
}).pipe(Atom.keepAlive);

export function captureUserConfiguration(
  session: EffectSession,
  userId: string,
): {
  readonly current: () => boolean;
  readonly read: Effect.Effect<UserData, unknown>;
  readonly replace: (configuration: UserData) => Effect.Effect<void, unknown>;
} {
  const { registry } = session;
  const owner = session.active && registry.get(synchronization);

  if (!owner) {
    throw new UserConfigurationSuperseded();
  }

  const current = () => {
    if (!session.active || registry.get(synchronization) !== owner) {
      return false;
    }

    const user = registry.get(activeUserSnapshot).user;

    return user?.isAnonymous === false && user.userId === userId;
  };

  const enter = () => {
    if (!current()) {
      throw new UserConfigurationSuperseded();
    }
  };

  const check = Effect.suspend(() => (current() ? Effect.void : Effect.fail(new UserConfigurationSuperseded())));
  const read = Effect.gen(function* readConfiguration() {
    yield* check;
    const user = yield* Effect.flatMap(UserConfiguration, service => service.readFresh()).pipe(
      Effect.provide(owner.authentication),
      Effect.provideService(GraphQLRequestAdmission, { enter }),
    );

    yield* check;

    if (user?.userId !== userId) {
      return yield* Effect.fail(new UserConfigurationSuperseded());
    }

    owner.verified = userId;
    const value = user.userConfiguration;

    return value && typeof value === 'object' && !Array.isArray(value) ? (structuredClone(value) as UserData) : {};
  });

  return {
    current,
    read: session.run(owner.lane.withPermit(read)),
    replace(configuration) {
      const snapshot = structuredClone(configuration);
      return session.run(
        owner.lane.withPermit(
          Effect.gen(function* replaceConfiguration() {
            yield* check;

            if (owner.verified !== userId && isObjectsEqual(yield* read, snapshot)) {
              return;
            }

            yield* Effect.flatMap(UserConfiguration, service => service.replace({ configuration: snapshot })).pipe(
              Effect.provide(owner.authentication),
              Effect.provideService(GraphQLRequestAdmission, {
                enter: () => {
                  enter();
                  owner.verified = null;
                },
              }),
            );

            yield* check;
            owner.verified = userId;
          }),
        ),
      );
    },
  };
}
