/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Data, Deferred, Effect, Exit, Scope } from 'effect';
import type { Atom, AtomRegistry } from 'effect/reactivity';

import type { EffectApplication } from '../../Effect/lifecycle/EffectApplication.js';
import type { EffectSession } from '../../Effect/lifecycle/EffectSession.js';
import type { ConfigurationCommand } from '../state/ConfigurationCommand.js';
import type { ConfigurationValue, ConfigurationWriteAttempt, ConfigurationWriteOutcome } from '../state/ConfigurationWriteAttempt.js';
import type { ServerConfigurationState } from '../state/createServerConfigurationState.js';
import { serverConfigurationState } from '../state/serverConfigurationState.js';
import { navigatorDefaultsState } from '../../Effect/state/navigatorDefaultsBinding.js';
import type { NavigatorDefaultsInput, NavigatorDefaultsWriteAttempt } from '../../Effect/state/NavigatorDefaultsWriteAttempt.js';
import { readServerPasswordPolicy, type PasswordPolicy } from '../../Effect/state/serverPasswordPolicyState.js';

export class ConfigurationSessionRetired extends Data.TaggedError('ConfigurationSessionRetired')<{
  readonly incarnation: string;
  readonly cause?: unknown;
}> {
  override get message(): string {
    return 'Configuration editing session is no longer current';
  }
}

type BoundWrite<T extends ConfigurationWriteAttempt | NavigatorDefaultsWriteAttempt> = {
  readonly attempt: T;
  readonly executeEffect: Effect.Effect<Effect.Success<T['execute']>, Effect.Error<T['execute']> | ConfigurationSessionRetired>;
  readonly synchronizeEffect: Effect.Effect<Effect.Success<T['synchronize']>, Effect.Error<T['synchronize']> | ConfigurationSessionRetired>;
  readonly execute: (signal?: AbortSignal) => Promise<Effect.Success<T['execute']>>;
  readonly synchronize: (signal?: AbortSignal) => Promise<Effect.Success<T['synchronize']>>;
};

export class ConfigurationSession {
  constructor(
    private readonly application: EffectApplication<unknown>,
    private readonly session: EffectSession,
    private readonly state: ServerConfigurationState,
  ) {}

  get active(): boolean {
    return (
      !this.application.isDisposed &&
      this.application.current === this.session &&
      this.session.active &&
      this.session.registry.get(serverConfigurationState) === this.state
    );
  }

  get incarnation(): string {
    return this.session.incarnation;
  }

  get effectSession(): EffectSession {
    return this.session;
  }

  get query(): ServerConfigurationState['query'] {
    return this.state.query;
  }

  get display(): NonNullable<Atom.Type<ServerConfigurationState['display']>> {
    this.assertActive();
    const display = this.session.registry.get(this.state.display);

    if (!display) {
      throw new Error('Server configuration is unavailable');
    }

    return display;
  }

  get distributed(): ServerConfigurationState['distributed'] {
    return this.state.distributed;
  }

  get write(): ServerConfigurationState['write'] {
    return this.state.write;
  }

  get productSettingsWrite(): Atom.Atom<Atom.Type<ServerConfigurationState['productSettingsWrite']>> {
    return this.state.productSettingsWrite;
  }

  readPasswordPolicy(signal?: AbortSignal): Promise<PasswordPolicy> {
    this.assertActive();
    return readServerPasswordPolicy(this.session, false, signal);
  }

  async readSnapshot(refresh = false, signal?: AbortSignal): Promise<ConfigurationValue> {
    signal?.throwIfAborted();
    this.assertActive();
    let value = await Effect.runPromise(this.runAttempt(refresh ? this.state.refreshSnapshot : this.state.readSnapshot), { signal });

    while (true) {
      signal?.throwIfAborted();
      this.assertActive();
      const current = this.session.registry.get(this.state.query);

      if (current._tag === 'Success' && !current.waiting && current.value === value) {
        return value;
      }

      value = await Effect.runPromise(this.runAttempt(this.state.readSnapshot), { signal });
    }
  }

  acquire<A, E>(effect: Effect.Effect<A, E, Scope.Scope | AtomRegistry.AtomRegistry>): Promise<{ value: A; close: () => Promise<void> }> {
    this.assertActive();
    return Effect.runPromise(
      this.session.activate(
        Effect.uninterruptibleMask(restore =>
          Effect.gen({ self: this }, function* acquireConfigurationEditingScope() {
            const parent = yield* Effect.scope;
            const registration = yield* Scope.fork(parent, 'sequential');
            const scope = yield* Scope.make('sequential');
            const settled = Deferred.makeUnsafe<void>();
            let closing = false;
            const close = (exit: Exit.Exit<unknown, unknown>): Effect.Effect<void> =>
              Effect.uninterruptible(
                Effect.suspend(() => {
                  if (closing) {
                    return Deferred.await(settled);
                  }

                  closing = true;

                  return Effect.flatMap(Effect.exit(Scope.close(scope, exit)), result => Deferred.done(settled, result).pipe(Effect.andThen(result)));
                }),
              );

            yield* Scope.addFinalizerExit(registration, close);
            const value = yield* restore(Scope.provide(effect, scope)).pipe(
              Effect.tap(() => Effect.sync(() => this.assertActive())),
              Effect.onError(cause => close(Exit.failCause(cause)).pipe(Effect.ensuring(Scope.close(registration, Exit.failCause(cause))))),
            );

            return { value, close: () => Effect.runPromise(close(Exit.void).pipe(Effect.ensuring(Scope.close(registration, Exit.void)))) };
          }),
        ),
      ),
    );
  }

  async execute(command: ConfigurationCommand, signal?: AbortSignal): Promise<ConfigurationWriteOutcome> {
    return await this.prepare(command).execute(signal);
  }

  prepare(command: ConfigurationCommand, admission: Effect.Effect<void> = Effect.void): BoundWrite<ConfigurationWriteAttempt> {
    this.assertActive();
    return this.bindAttempt(this.state.begin(command, admission));
  }

  reserveProductSettingsWrite(
    configuration: Readonly<Record<string, unknown>> | null,
    signal: AbortSignal,
    admit: () => void,
  ): {
    handle: ReturnType<ConfigurationSession['prepare']>;
    inherited: boolean;
    release: () => void;
  } | null {
    this.assertActive();
    signal.throwIfAborted();
    const registry = this.session.registry;
    const slot = this.state.productSettingsWrite;
    const retained = registry.get(slot);

    if (retained?.running) {
      throw new Error('Product settings save is already running');
    }

    let attempt = retained?.attempt;

    if (!attempt) {
      if (!configuration) {
        return null;
      }

      attempt = this.state.beginProductSettingsWrite(configuration, () => {
        signal.throwIfAborted();
        this.assertActive();
        admit();
      });
    }

    const reservation = { attempt, running: true };
    const release = () => {
      if (!this.active || registry.get(slot) !== reservation) {
        return;
      }

      const progress = reservation.attempt.receipt._tag;
      const unresolved = progress === 'RequestEntered' || progress === 'Uncertain' || progress === 'Acknowledged' || progress === 'RefreshFailed';
      registry.set(slot, unresolved ? { attempt: reservation.attempt, running: false } : null);
    };

    try {
      registry.set(slot, reservation);
    } catch (cause) {
      release();
      throw cause;
    }

    return { handle: this.bindAttempt(attempt), inherited: retained !== null, release };
  }

  private bindAttempt(attempt: ConfigurationWriteAttempt) {
    const executeEffect = this.runAttempt(attempt.execute);
    const synchronizeEffect = this.runAttempt(attempt.synchronize);

    return {
      attempt,
      executeEffect,
      synchronizeEffect,
      execute: (signal?: AbortSignal) => Effect.runPromise(executeEffect, { signal }),
      synchronize: (signal?: AbortSignal) => Effect.runPromise(synchronizeEffect, { signal }),
    };
  }

  prepareNavigator(
    settings: NavigatorDefaultsInput,
    writeAdmission: Effect.Effect<void> = Effect.void,
  ): BoundWrite<NavigatorDefaultsWriteAttempt> & { readonly admission: Effect.Effect<void> } {
    this.assertActive();
    const state = this.session.registry.get(navigatorDefaultsState);

    if (!state) {
      throw new ConfigurationSessionRetired({ incarnation: this.incarnation });
    }

    const epoch = this.session.registry.get(state.snapshot).epoch;
    const attempt = state.begin(settings, epoch, writeAdmission);
    const isCurrent = () =>
      this.active && this.session.registry.get(navigatorDefaultsState) === state && this.session.registry.get(state.snapshot).epoch === epoch;

    const admission = Effect.suspend(() => (isCurrent() ? Effect.void : Effect.interrupt));

    const run = <A, E>(effect: Effect.Effect<A, E, AtomRegistry.AtomRegistry>): Effect.Effect<A, E | ConfigurationSessionRetired> => {
      const admitted = Effect.suspend((): Effect.Effect<A, E | ConfigurationSessionRetired, AtomRegistry.AtomRegistry> =>
        isCurrent() ? effect : Effect.fail(new ConfigurationSessionRetired({ incarnation: this.incarnation })),
      );

      return this.runAttempt(admitted).pipe(
        Effect.matchCauseEffect({
          onFailure: (cause): Effect.Effect<never, E | ConfigurationSessionRetired> =>
            isCurrent() ? Effect.failCause(cause) : Effect.fail(new ConfigurationSessionRetired({ incarnation: this.incarnation, cause })),
          onSuccess: result =>
            isCurrent() ? Effect.succeed(result) : Effect.fail(new ConfigurationSessionRetired({ incarnation: this.incarnation })),
        }),
      );
    };

    const executeEffect = run(attempt.execute);
    const synchronizeEffect = run(attempt.synchronize);

    return {
      attempt,
      admission,
      executeEffect,
      synchronizeEffect,
      execute: (signal?: AbortSignal) => Effect.runPromise(executeEffect, { signal }),
      synchronize: (signal?: AbortSignal) => Effect.runPromise(synchronizeEffect, { signal }),
    };
  }

  private runAttempt<A, E>(effect: Effect.Effect<A, E, AtomRegistry.AtomRegistry>): Effect.Effect<A, E | ConfigurationSessionRetired> {
    return Effect.suspend(() =>
      this.active
        ? this.session.run(effect).pipe(
            Effect.matchCauseEffect({
              onFailure: (cause): Effect.Effect<never, E | ConfigurationSessionRetired> =>
                this.active ? Effect.failCause(cause) : Effect.fail(new ConfigurationSessionRetired({ incarnation: this.incarnation, cause })),
              onSuccess: result =>
                this.active ? Effect.succeed(result) : Effect.fail(new ConfigurationSessionRetired({ incarnation: this.incarnation })),
            }),
          )
        : Effect.fail(new ConfigurationSessionRetired({ incarnation: this.incarnation })),
    );
  }

  assertActive(cause?: unknown): void {
    if (!this.active) {
      throw new ConfigurationSessionRetired({ incarnation: this.incarnation, cause });
    }
  }
}
