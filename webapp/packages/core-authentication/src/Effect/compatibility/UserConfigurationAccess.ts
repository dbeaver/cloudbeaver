/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { isObjectsEqual } from '@cloudbeaver/core-utils';
import { Effect, Layer, Semaphore } from 'effect';
import { Atom } from 'effect/reactivity';

import type { UserData } from '../../IUserDataStorage.js';
import { AuthenticationApi } from '../api/AuthenticationApi.js';
import { UserConfiguration } from '../domain/UserConfiguration.js';

const capability = UserConfiguration.layer.pipe(Layer.provide(AuthenticationApi.layer));

@injectable(() => [EffectCompatibilityBootstrap])
export class UserConfigurationAccess {
  private readonly lane = Semaphore.makeUnsafe(1);
  private readonly uncertain = new Set<string>();
  private readonly verified = new WeakMap<EffectSession, string>();

  constructor(private readonly effects: EffectCompatibilityBootstrap) {}

  load(userId: string, signal: AbortSignal): Promise<{ readonly data: UserData; readonly isCurrent: () => boolean }> {
    return this.serial(async () => {
      const access = await this.capture(signal);
      const data = await this.read(access, userId);

      return { data, isCurrent: access.isCurrent };
    });
  }

  save(userId: string, configuration: UserData, signal: AbortSignal): Promise<boolean> {
    const snapshot = structuredClone(configuration);

    return this.serial(async () => {
      if (signal.aborted) {
        return false;
      }

      const access = await this.capture(signal);

      if (this.uncertain.has(userId) || this.verified.get(access.session) !== userId) {
        const latest = await this.read(access, userId);
        access.enter();

        if (isObjectsEqual(latest, snapshot)) {
          this.uncertain.delete(userId);
          return true;
        }
      }

      let entered = false;

      try {
        await access.write(
          Effect.flatMap(UserConfiguration, service => service.replace({ configuration: snapshot })),
          () => {
            entered = true;
          },
        );
      } catch (error) {
        if (entered) {
          this.uncertain.add(userId);
        }

        throw error;
      }

      this.uncertain.delete(userId);

      return access.isCurrent();
    });
  }

  private serial<A>(run: () => Promise<A>): Promise<A> {
    return Effect.runPromise(this.lane.withPermit(Effect.tryPromise({ try: run, catch: cause => cause })));
  }

  private async capture(signal: AbortSignal) {
    const application = this.effects.application;
    const binding = await this.effects.runPromise(
      Effect.map(Atom.get(sessionGraphQLTransport), transport => ({
        session: application.current,
        transport,
      })),
      signal,
    );

    const { session, transport } = binding;

    if (!session || !transport) {
      throw new Error('The user configuration session is unavailable');
    }

    const isCurrent = () => !signal.aborted && session.active && session.registry.get(sessionGraphQLTransport) === transport;
    const enter = () => {
      if (!isCurrent()) {
        throw new Error('The user configuration operation was superseded');
      }
    };

    const request = <A, E>(operation: Effect.Effect<A, E, UserConfiguration>, dispatch?: () => void) =>
      operation.pipe(
        Effect.provide(capability),
        Effect.provide(transport.protocolLayer),
        Effect.provideService(GraphQLRequestAdmission, {
          enter: () => {
            enter();
            dispatch?.();
          },
        }),
      );

    enter();

    return {
      session,
      isCurrent,
      enter,
      read: <A, E>(operation: Effect.Effect<A, E, UserConfiguration>) => Effect.runPromise(session.run(request(operation)), { signal }),
      write: <A, E>(operation: Effect.Effect<A, E, UserConfiguration>, dispatch: () => void) => Effect.runPromise(request(operation, dispatch)),
    };
  }

  private async read(access: Awaited<ReturnType<UserConfigurationAccess['capture']>>, userId: string): Promise<UserData> {
    const user = await access.read(Effect.flatMap(UserConfiguration, service => service.readFresh()));
    access.enter();

    if (user?.userId !== userId) {
      throw new Error('The user configuration response did not match the requested user');
    }

    this.verified.set(access.session, userId);
    const configuration = user.userConfiguration;

    return configuration && typeof configuration === 'object' && !Array.isArray(configuration) ? (structuredClone(configuration) as UserData) : {};
  }
}
