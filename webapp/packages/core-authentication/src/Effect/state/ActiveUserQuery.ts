/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectRuntimeService } from '@cloudbeaver/core-root/Effect/lifecycle/EffectRuntimeService.js';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { serverSessionState } from '@cloudbeaver/core-root/Effect/state/serverSessionState.js';
import { serverConfigurationState } from '@cloudbeaver/core-root/ServerConfiguration/state/serverConfigurationState.js';
import type { UserInfo } from '@cloudbeaver/core-sdk';
import { GraphQLRequestAdmission } from '@cloudbeaver/core-sdk/effect';
import { Cause, Effect, Exit, Fiber, Option, type Scope, Semaphore } from 'effect';
import { AsyncResult, Atom, AtomRegistry } from 'effect/reactivity';

import { ActiveUserReadSuperseded } from '../compatibility/readActiveUser.js';
import { sessionAuthentication } from '../composition/sessionAuthentication.js';
import { ActiveUser } from '../domain/ActiveUser.js';
import { activeIdentityRevision, activeUserRecord, activeUserSnapshot } from './activeUserState.js';

export const UNAUTHORIZED_ID = 'unauthorized';

interface IActiveUserEvents {
  readonly invalidated: (session: EffectSession) => void;
  readonly changed: (id: string) => void;
  readonly updated: () => void;
  readonly failed: (error: Error) => void;
}

export const activeUserQuery = Atom.make<((force?: boolean) => Effect.Effect<UserInfo | null, unknown>) | null>(null).pipe(Atom.keepAlive);
type PasswordChange = (oldPassword: string, newPassword: string, current: () => boolean) => Effect.Effect<void, unknown>;
const passwordChange = Atom.make<PasswordChange | null>(null).pipe(Atom.keepAlive);

export function changeLocalPassword(
  session: EffectSession,
  oldPassword: string,
  newPassword: string,
  current: () => boolean,
): Effect.Effect<void, unknown> {
  const command = session.active && session.registry.get(passwordChange);
  return command ? command(oldPassword, newPassword, current) : Effect.fail(new ActiveUserReadSuperseded());
}

export function readActiveUser(session: EffectSession, force = false): Effect.Effect<UserInfo | null, unknown> {
  return Effect.suspend(() => {
    const read = session.active && session.registry.get(activeUserQuery);
    return read ? read(force) : Effect.fail(new ActiveUserReadSuperseded());
  });
}

export class ActiveUserQuery {
  private lastAcceptedId = UNAUTHORIZED_ID;
  private transition = 0;
  private completed = 0;
  private readonly lane = Semaphore.makeUnsafe(1);
  private rotating = false;
  private flight?: {
    readonly token: object;
    readonly transition: number;
    readonly requested: number;
    readonly session: EffectSession | undefined;
    readonly result: Effect.Effect<UserInfo | null, unknown>;
  };

  constructor(
    private readonly application: () => EffectRuntimeService['Service'],
    private readonly locale: () => string,
    private readonly events: IActiveUserEvents,
    private readonly scope?: Scope.Scope,
  ) {}

  get generation(): number {
    return this.transition;
  }

  observe(): () => void {
    const application = this.application();
    let release: (() => void) | undefined;
    const stop = application.registry.subscribe(
      application.session,
      result => {
        release?.();
        release = undefined;

        if (result._tag !== 'Success' || !result.value.active) {
          return;
        }

        const session = result.value;
        const { registry } = session;
        const server = registry.get(serverSessionState);

        if (!server) {
          return;
        }

        const read = (force = false): Effect.Effect<UserInfo | null, unknown> =>
          this.read(session, force).pipe(
            Effect.flatMap(user =>
              session.active && registry.get(activeUserQuery) === read ? Effect.succeed(user) : Effect.fail(new ActiveUserReadSuperseded()),
            ),
          );

        const change: PasswordChange = (oldPassword, newPassword, current) => {
          const user = session.active && registry.get(activeUserSnapshot).user;
          const authentication = session.active && registry.get(sessionAuthentication);
          const transition = this.transition;

          if (!user || !user.userId || user.isAnonymous || !authentication) {
            return Effect.fail(new ActiveUserReadSuperseded());
          }

          const admitted = () =>
            session.active &&
            application.current === session &&
            transition === this.transition &&
            registry.get(passwordChange) === change &&
            registry.get(sessionAuthentication) === authentication &&
            registry.get(activeUserSnapshot).user?.userId === user.userId &&
            current();

          const operation = Effect.flatMap(ActiveUser, active => active.changeLocalPassword({ oldPassword, newPassword })).pipe(
            Effect.provide(authentication),
            Effect.provideService(GraphQLRequestAdmission, {
              enter: () => {
                if (!admitted()) {
                  throw new ActiveUserReadSuperseded();
                }
              },
            }),
          );

          return session.run(
            this.serialize(
              Effect.gen({ self: this }, function* changePassword() {
                if (!admitted()) {
                  return yield* Effect.fail(new ActiveUserReadSuperseded());
                }

                registry.update(activeUserRecord, state => ({ ...state, writing: true }));

                try {
                  yield* operation;
                } finally {
                  if (session.active) {
                    registry.update(activeUserRecord, state => ({ ...state, writing: false }));
                  }
                }

                if (!admitted()) {
                  return yield* Effect.fail(new ActiveUserReadSuperseded());
                }

                this.events.updated();
              }),
            ),
          );
        };

        registry.set(passwordChange, change);
        registry.set(activeUserQuery, read);
        const unsubscribe = registry.subscribe(server.revision, () => {
          if (session.active && !this.rotating) {
            registry.update(activeUserRecord, state => ({ ...state, revision: state.revision + 1 }));
            this.events.invalidated(session);
          }
        });

        release = () => {
          unsubscribe();

          if (session.active && registry.get(activeUserQuery) === read) {
            registry.set(passwordChange, null);
            registry.set(activeUserQuery, null);
          }
        };
      },
      { immediate: true },
    );

    return () => {
      stop();
      release?.();
    };
  }

  serialize<A, E>(operation: Effect.Effect<A, E>): Effect.Effect<A, E> {
    return this.lane.withPermit(operation);
  }

  read(session: EffectSession | undefined, force = false): Effect.Effect<UserInfo | null, unknown> {
    const transition = this.transition;
    const requested = this.completed;

    return Effect.suspend(() => {
      if (transition !== this.transition || (session && (!session.active || this.application().current !== session))) {
        return Effect.fail(new ActiveUserReadSuperseded());
      }

      const cached = session?.registry.get(activeUserSnapshot);

      if (!force && cached?.fresh) {
        return Effect.succeed(cached.user);
      }

      const pending = this.flight;

      if (pending && pending.transition === transition && pending.session === session && pending.requested === requested) {
        return pending.result;
      }

      return Effect.gen({ self: this }, function* shareActiveUserRead() {
        // The Effect runner can acquire the lane synchronously. Publish the flight before it starts.
        const token = {};
        const operation = this.serialize(this.synchronize(transition, session, force, requested, false)).pipe(
          Effect.ensuring(
            Effect.sync(() => {
              if (this.flight?.token === token) {
                this.flight = undefined;
              }
            }),
          ),
        );

        const result = this.scope
          ? Fiber.join(yield* Effect.forkIn(operation, this.scope, { startImmediately: false }))
          : yield* Effect.cached(operation);

        const flight = { token, transition, requested, session, result };
        this.flight = flight;

        return yield* flight.result;
      });
    });
  }

  get rotate(): Effect.Effect<void, unknown> {
    return Effect.suspend(() => {
      const transition = ++this.transition;
      return this.application().resetSession.pipe(
        Effect.andThen(this.serialize(this.synchronize(transition, undefined, true, this.completed, true))),
        Effect.asVoid,
      );
    });
  }

  private synchronize(transition: number, started: EffectSession | undefined, force: boolean, requested: number, rotation: boolean) {
    return Effect.gen({ self: this }, function* synchronizeActiveUser() {
      const application = this.application();
      const capture = application.run(
        Effect.flatMap(AtomRegistry.AtomRegistry, registry => {
          const session = application.current;
          return session?.active && registry === session.registry ? Effect.succeed(session) : Effect.fail(new ActiveUserReadSuperseded());
        }),
      );

      let session = started ?? (yield* capture);
      let rotated = rotation;

      while (true) {
        if (!session.active || transition !== this.transition || application.current !== session) {
          return yield* Effect.fail(new ActiveUserReadSuperseded());
        }

        const { registry } = session;
        const snapshot = registry.get(activeUserSnapshot);

        if (!rotated && (!force || requested !== this.completed)) {
          if (snapshot.fresh) {
            return snapshot.user;
          }

          if (snapshot.failed && snapshot.result._tag === 'Failure') {
            return yield* Effect.failCause(snapshot.result.cause);
          }
        }

        const authentication = registry.get(sessionAuthentication);
        const server = registry.get(serverSessionState);
        const configuration = registry.get(serverConfigurationState);

        if (!authentication || !server || !configuration) {
          return yield* Effect.fail(new ActiveUserReadSuperseded());
        }

        const target = session;
        const current = () =>
          target.active && application.current === target && transition === this.transition && registry.get(sessionAuthentication) === authentication;

        const enter = () => {
          if (!current()) {
            throw new ActiveUserReadSuperseded();
          }
        };

        const previous = snapshot.result;
        const waiting = AsyncResult.waiting(previous);
        registry.update(activeUserRecord, record => ({ ...record, result: waiting }));
        let revision = registry.get(activeUserRecord).revision;
        let readFailure: Error | undefined;
        const load = Effect.gen({ self: this }, function* loadActiveUser() {
          if (!rotated) {
            if (yield* Atom.get(server.outdated)) {
              yield* configuration.readSnapshot;
            }

            yield* Effect.try(enter);
            yield* server.readSnapshot(this.locale());
          }

          yield* Effect.try(enter);
          revision = registry.get(activeUserRecord).revision;
          const user = yield* Effect.flatMap(ActiveUser, service => service.readFresh()).pipe(
            Effect.provide(authentication),
            Effect.provideService(GraphQLRequestAdmission, { enter }),
            Effect.tapError(error =>
              Effect.sync(() => {
                if (error instanceof Error) {
                  readFailure = error;
                }
              }),
            ),
          );

          return structuredClone(user) as unknown as UserInfo | null;
        });

        const result = yield* Effect.exit(target.run(load)).pipe(
          Effect.onInterrupt(() =>
            Effect.sync(() => {
              if (current()) {
                registry.update(activeUserRecord, record => (record.result === waiting ? { ...record, result: previous } : record));
              }
            }),
          ),
        );

        if (!current()) {
          return yield* Effect.fail(new ActiveUserReadSuperseded());
        }

        if (registry.get(activeUserRecord).revision !== revision) {
          registry.update(activeUserRecord, record => (record.result === waiting ? { ...record, result: previous } : record));
          continue;
        }

        if (Exit.isFailure(result)) {
          if (Cause.hasInterruptsOnly(result.cause)) {
            registry.update(activeUserRecord, record => (record.result === waiting ? { ...record, result: previous } : record));
            return yield* Effect.failCause(result.cause);
          }

          const failure = AsyncResult.failureWithPrevious(result.cause, { previous: Option.some(previous) });

          registry.update(activeUserRecord, record => (record.result === waiting ? { ...record, result: failure, settled: revision } : record));
          this.completed++;

          if (readFailure && current() && registry.get(activeUserSnapshot).failed && registry.get(activeUserRecord).result === failure) {
            this.events.failed(readFailure);
          }

          return yield* Effect.failCause(result.cause);
        }

        const user = result.value;
        const id = user?.userId || UNAUTHORIZED_ID;

        if (!rotated && id !== this.lastAcceptedId) {
          yield* application.resetSession;
          session = yield* capture;
          rotated = true;
          continue;
        }

        if (rotation) {
          this.rotating = true;

          try {
            yield* Effect.provideService(server.invalidate, AtomRegistry.AtomRegistry, registry);
          } finally {
            this.rotating = false;
          }
        }

        if (!current()) {
          return yield* Effect.fail(new ActiveUserReadSuperseded());
        }

        const changed = this.lastAcceptedId !== id;
        this.lastAcceptedId = id;
        this.completed++;
        registry.update(activeUserRecord, record => ({ ...record, result: AsyncResult.success(user), settled: revision, configurationReceipt: {} }));

        if (current() && changed) {
          this.events.changed(id);

          if (current()) {
            registry.update(activeIdentityRevision, value => value + 1);
          }
        }

        if (current()) {
          this.events.updated();
        }

        if (!current()) {
          return yield* Effect.fail(new ActiveUserReadSuperseded());
        }

        return user;
      }
    });
  }
}
