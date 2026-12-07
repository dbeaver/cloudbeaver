/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { ServerConfigResource } from '@cloudbeaver/core-root';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import type { ILoadableState } from '@cloudbeaver/core-utils';
import { Effect } from 'effect';
import { AtomRegistry } from 'effect/reactivity';
import { createAtom, observable, runInAction } from 'mobx';

import type { AuthProvider } from '../../AuthProvider.js';
import {
  emptyPublicAuthProviders,
  type IPublicAuthProviderSnapshot,
  loadPublicAuthProviders,
  publicAuthProviders,
} from '../state/publicAuthProviders.js';

interface IPublicAuthProviderCapture {
  readonly snapshot: IPublicAuthProviderSnapshot;
  read(force?: boolean, signal?: AbortSignal): Promise<readonly AuthProvider[]>;
}

@injectable(() => [EffectCompatibilityBootstrap, ServerConfigResource])
export class PublicAuthProviderAccess extends Bootstrap {
  private readonly changed = observable.box(0);
  private readonly captureObservations = new WeakMap<EffectSession, ReturnType<typeof createAtom>>();
  private unsubscribeSession?: () => void;
  private unsubscribeCatalog?: () => void;

  constructor(
    private readonly effects: EffectCompatibilityBootstrap,
    private readonly serverConfigResource: ServerConfigResource,
  ) {
    super();
  }

  get snapshot(): IPublicAuthProviderSnapshot {
    this.changed.get();
    const session = this.effects.applicationIfInitialized?.current;

    return session?.active ? session.registry.get(publicAuthProviders) : emptyPublicAuthProviders;
  }

  get enabledIds(): readonly string[] {
    return this.serverConfigResource.enabledAuthProviders;
  }

  get enabledConfigurable(): readonly AuthProvider[] {
    const enabled = new Set(this.enabledIds);
    return this.snapshot.rows.filter(provider => provider.configurable && enabled.has(provider.id));
  }

  capture(session: EffectSession, isCurrent?: () => boolean): IPublicAuthProviderCapture {
    const observation = this.observeCapture(session);
    const active = () => session.active && (isCurrent?.() ?? true);

    return {
      get snapshot() {
        observation.reportObserved();
        return active() ? session.registry.get(publicAuthProviders) : emptyPublicAuthProviders;
      },
      read: (force, signal) => loadPublicAuthProviders(session, force, signal ? () => !signal.aborted && active() : active),
    };
  }

  override load(): void {
    const application = this.effects.application;
    const notify = () => runInAction(() => this.changed.set(this.changed.get() + 1));
    this.unsubscribeSession = application.registry.subscribe(
      application.session,
      result => {
        this.unsubscribeCatalog?.();
        this.unsubscribeCatalog =
          result._tag === 'Success' && result.value.active ? result.value.registry.subscribe(publicAuthProviders, notify) : undefined;

        notify();
      },
      { immediate: true },
    );
  }

  read(force = false): Promise<readonly AuthProvider[]> {
    const application = this.effects.application;

    return application.current?.active
      ? loadPublicAuthProviders(application.current, force)
      : this.effects.runPromise(
          Effect.flatMap(AtomRegistry.AtomRegistry, registry => {
            const session = application.current;

            return session?.active && session.registry === registry
              ? Effect.tryPromise({ try: () => loadPublicAuthProviders(session, force), catch: cause => cause })
              : Effect.interrupt;
          }),
        );
  }

  loader(): ILoadableState {
    const getException = () => this.snapshot.exception;

    return {
      get exception() {
        return getException();
      },
      isError: () => !!getException(),
      isLoaded: () => this.snapshot.loaded,
      isLoading: () => this.snapshot.loading,
      isOutdated: () => !this.snapshot.fresh,
      load: async () => {
        await this.read();
      },
      reload: async () => {
        await this.read(true);
      },
    };
  }

  protected override dispose(): void {
    this.unsubscribeSession?.();
    this.unsubscribeCatalog?.();
  }

  private observeCapture(session: EffectSession) {
    let observation = this.captureObservations.get(session);

    if (!observation) {
      let unsubscribeCatalog: (() => void) | undefined;
      let unsubscribeSession: (() => void) | undefined;
      const captured = createAtom(
        'Captured public authentication providers',
        () => {
          if (session.active) {
            unsubscribeCatalog = session.registry.subscribe(publicAuthProviders, () => captured.reportChanged());
            const application = this.effects.applicationIfInitialized;

            if (application?.current === session) {
              unsubscribeSession = application.registry.subscribe(application.session, () => {
                if (!session.active) {
                  captured.reportChanged();
                }
              });
            }
          }
        },
        () => {
          unsubscribeCatalog?.();
          unsubscribeSession?.();
          unsubscribeCatalog = unsubscribeSession = undefined;
        },
      );

      observation = captured;
      this.captureObservations.set(session, observation);
    }

    return observation;
  }
}
