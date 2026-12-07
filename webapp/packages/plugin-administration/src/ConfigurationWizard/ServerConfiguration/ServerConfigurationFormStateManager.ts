/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { Atom, AtomRef } from 'effect/reactivity';
import { LoadingError } from '@cloudbeaver/core-utils';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { ConfigurationSession } from '@cloudbeaver/core-root/ServerConfiguration/compatibility/ConfigurationSession.js';

import { ServerConfigurationFormService } from './ServerConfigurationFormService.js';
import type { ServerConfigurationFormState } from './ServerConfigurationFormState.js';

interface ConfigurationFormReadiness {
  readonly formState: ServerConfigurationFormState | null;
  readonly failure: LoadingError | null;
}

const emptyReadiness: ConfigurationFormReadiness = { formState: null, failure: null };

@injectable(() => [ServerConfigurationFormService, EffectCompatibilityBootstrap])
export class ServerConfigurationFormStateManager extends Bootstrap {
  private readonly readiness = AtomRef.make<ConfigurationFormReadiness>(emptyReadiness);
  private closing: Promise<void> | undefined;
  private creating?: { configuration: ConfigurationSession; promise: Promise<ServerConfigurationFormState> };
  private revision = 0;
  private disposed = false;
  private disposal?: Promise<void>;
  private unsubscribe?: () => void;

  constructor(
    private readonly serverConfigurationFormService: ServerConfigurationFormService,
    private readonly runtime: EffectCompatibilityBootstrap,
  ) {
    super();
  }

  get formState(): ServerConfigurationFormState | null {
    return this.getSnapshot().formState;
  }

  get failure(): LoadingError | null {
    return this.getSnapshot().failure;
  }

  readonly getSnapshot = (): ConfigurationFormReadiness => this.readiness.value;

  readonly subscribe = (listener: () => void): (() => void) => this.readiness.subscribe(listener);

  override load(): void {
    const application = this.runtime.application;
    this.unsubscribe = application.registry.subscribe(application.session, () =>
      Atom.batch(() => {
        const { formState: state, failure } = this.getSnapshot();

        if (!this.disposed && state && !state.current && !failure) {
          const revision = this.revision;
          state.retire();

          if (!this.failure) {
            this.fail(revision, state, new Error('Configuration session has changed'));
          }
        }
      }),
    );
  }

  create(): Promise<ServerConfigurationFormState> {
    if (this.disposed) {
      return Promise.reject(new Error('Configuration form manager has been disposed'));
    }

    if (this.creating?.configuration.active) {
      return this.creating.promise;
    }

    if (this.formState?.current) {
      return Promise.resolve(this.formState);
    }

    return this.request(this.revision, this.formState);
  }

  async save(): Promise<boolean> {
    if (!this.formState) {
      return false;
    }

    return await this.formState.save();
  }

  destroy(): Promise<void> {
    const { state, closing, revision } = this.beginDetach();
    Atom.batch(() => this.publishDetach(revision, state));

    return closing;
  }

  private request(revision: number, form: ServerConfigurationFormState | null): Promise<ServerConfigurationFormState> {
    try {
      return this.start(this.serverConfigurationFormService.captureSession());
    } catch (cause) {
      return Promise.reject(this.fail(revision, form, cause));
    }
  }

  private start(configuration: ConfigurationSession): Promise<ServerConfigurationFormState> {
    const { state, closing, revision } = this.beginDetach();
    const promise = this.acquire(configuration, revision, closing).catch(cause => {
      if (this.creating?.promise === promise) {
        this.creating = undefined;
      }

      throw this.fail(revision, null, cause);
    });

    this.creating = { configuration, promise };
    void promise.catch(() => undefined);
    Atom.batch(() => this.publishDetach(revision, state));

    return promise;
  }

  private beginDetach() {
    const revision = ++this.revision;
    const pending = this.creating;
    const state = this.formState;
    this.creating = undefined;
    const prior = this.closing ?? Promise.resolve();
    const drained = pending
      ? pending.promise.then(
          () => undefined,
          () => undefined,
        )
      : prior;

    const closing = state ? drained.then(() => state.dispose()) : drained;
    this.closing = closing.catch(() => undefined);

    return { state, closing, revision };
  }

  private publishDetach(revision: number, state: ServerConfigurationFormState | null): void {
    state?.retire();

    if (revision === this.revision) {
      this.publish(emptyReadiness);
    }
  }

  private async acquire(configuration: ConfigurationSession, revision: number, closing: Promise<void>): Promise<ServerConfigurationFormState> {
    await closing;

    if (!this.owns(revision, null) || !configuration.active) {
      throw new Error('Configuration form creation has been superseded');
    }

    const state = await this.serverConfigurationFormService.createForm(configuration, () => this.owns(revision, null));

    if (!this.owns(revision, null) || !state.current) {
      await state.dispose();
      throw new Error('Configuration form creation has been superseded');
    }

    this.creating = undefined;
    this.publish({ formState: state, failure: null });

    if (!this.owns(revision, state) || !state.current) {
      throw new Error('Configuration form creation has been superseded');
    }

    return state;
  }

  private owns(revision: number, form: ServerConfigurationFormState | null): boolean {
    return !this.disposed && revision === this.revision && this.formState === form;
  }

  private fail(revision: number, form: ServerConfigurationFormState | null, cause: unknown): Error {
    if (!this.owns(revision, form)) {
      return new AggregateError([cause], 'Configuration form creation has been superseded');
    }

    const failure = new ConfigurationFormLoadingError(() => {
      if (!this.owns(revision, form) || this.failure !== failure) {
        return;
      }

      void this.request(revision, form).catch(() => undefined);
    }, cause);

    this.publish({ formState: form, failure });

    return failure;
  }

  private publish(snapshot: ConfigurationFormReadiness): void {
    this.readiness.set(snapshot);
  }

  protected override dispose(): Promise<void> {
    if (this.disposal) {
      return this.disposal;
    }

    const { promise, resolve, reject } = Promise.withResolvers<void>();
    this.disposal = promise;
    this.disposed = true;
    void this.release().then(resolve, reject);

    return promise;
  }

  private async release(): Promise<void> {
    try {
      this.unsubscribe?.();
    } finally {
      await this.destroy();
    }
  }
}

class ConfigurationFormLoadingError extends LoadingError {
  constructor(
    private readonly retry: () => void,
    cause: unknown,
  ) {
    super(retry, 'Application is unable to load resource', { cause });
  }

  override refresh(): void {
    this.retry();
  }
}
