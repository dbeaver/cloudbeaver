/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { retainSessionTopic } from '@cloudbeaver/core-root/Effect/compatibility/retainSessionTopic.js';
import type { AiFunction } from '@cloudbeaver/core-sdk';
import { type ILoadableState, LoadingError } from '@cloudbeaver/core-utils';
import { Cause } from 'effect';
import { createAtom } from 'mobx';

import { aiFunctionCatalogSnapshot, loadAIFunctionCatalog } from './aiFunctionCatalogState.js';

@injectable(() => [EffectCompatibilityBootstrap])
export class AIFunctionCatalog {
  private releaseObservation?: () => void;
  private demand?: AbortController;
  private readonly observation = createAtom(
    'AI function catalog',
    () => this.observeSession(),
    () => {
      this.releaseObservation?.();
      this.releaseObservation = undefined;
    },
  );
  private readonly loaderObservation = createAtom(
    'AI function catalog loader',
    () => {
      this.demand = new AbortController();
    },
    () => {
      this.demand?.abort();
      this.demand = undefined;
    },
  );

  constructor(private readonly runtime: EffectCompatibilityBootstrap) {}

  find(id: string): AiFunction | undefined {
    return this.snapshot()?.data?.find(func => func.id === id);
  }

  loaderState(): ILoadableState {
    const read = () => {
      this.loaderObservation.reportObserved();

      return this.snapshot();
    };

    const currentSession = () => this.runtime.applicationIfInitialized?.current;
    const load = (retry: boolean) => {
      const session = currentSession();

      return session && this.demand ? loadAIFunctionCatalog(session, this.demand.signal, retry) : Promise.resolve();
    };

    return {
      get exception() {
        const snapshot = read();

        if (!snapshot || snapshot.result._tag !== 'Failure' || snapshot.loading) {
          return null;
        }

        const result = snapshot.result;
        const session = currentSession();

        return new LoadingError(
          () => {
            if (session === currentSession() && read()?.result === result) {
              void load(true).catch(() => {});
            }
          },
          undefined,
          { cause: Cause.squash(result.cause) },
        );
      },
      isLoading: () => read()?.loading === true,
      isLoaded: () => read()?.data !== undefined,
      isError: () => {
        const snapshot = read();

        return snapshot?.result._tag === 'Failure' && !snapshot.loading;
      },
      isOutdated: () => read()?.outdated ?? true,
      isLoadable: () => read()?.loading === false,
      load: () => load(false),
      reload: () => load(true),
    };
  }

  private snapshot() {
    this.observation.reportObserved();
    const session = this.runtime.applicationIfInitialized?.current;

    return session?.active ? session.registry.get(aiFunctionCatalogSnapshot) : undefined;
  }

  private observeSession(): void {
    const application = this.runtime.applicationIfInitialized;

    if (application) {
      this.releaseObservation = retainSessionTopic(application, isCurrent => {
        const session = application.current!;
        const unsubscribe = session.registry.subscribe(
          aiFunctionCatalogSnapshot,
          () => {
            if (isCurrent()) {
              this.observation.reportChanged();
            }
          },
          { immediate: true },
        );

        return () => {
          unsubscribe();
          this.observation.reportChanged();
        };
      });
    }
  }
}
