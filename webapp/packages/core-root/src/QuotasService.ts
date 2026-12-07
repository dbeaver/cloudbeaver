/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { injectable } from '@cloudbeaver/core-di';
import { Effect, Option } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';
import { createAtom } from 'mobx';

import { EffectCompatibilityBootstrap } from './Effect/compatibility/EffectCompatibilityBootstrap.js';
import { serverQuotasQuery } from './Effect/state/serverQuotasState.js';

interface IQuotas {
  sqlMaxRunningQueries: number;
  sqlResultSetRowsLimit: number;
  sqlResultSetMemoryLimit: number;
  sqlTextPreviewMaxLength: number;
  sqlBinaryPreviewMaxLength: number;
}

type QuotaKey = keyof IQuotas;

const DEFAULT_QUOTAS: IQuotas = {
  sqlMaxRunningQueries: 100,
  sqlResultSetRowsLimit: 100000,
  sqlResultSetMemoryLimit: 2000000,
  sqlTextPreviewMaxLength: 4096,
  sqlBinaryPreviewMaxLength: 261120,
};

const retainedQuotas = Atom.make(get => {
  const query = get(serverQuotasQuery);
  return query ? get(query) : null;
});

export interface IQuotaConsumer {
  getQuota(key: QuotaKey): number;
  release(): void;
}

@injectable(() => [EffectCompatibilityBootstrap])
export class QuotasService {
  constructor(private readonly runtime: EffectCompatibilityBootstrap) {}

  retain(): IQuotaConsumer {
    const session = this.runtime.applicationIfInitialized?.current;

    if (!session?.active) {
      return { getQuota: key => DEFAULT_QUOTAS[key], release: () => {} };
    }

    const controller = new AbortController();
    const observation = createAtom('Result quotas');
    let mounted = false;
    const scoped = Effect.acquireRelease(
      Effect.sync(() => {
        const release = session.registry.subscribe(retainedQuotas, () => observation.reportChanged());
        mounted = true;
        observation.reportChanged();

        return release;
      }),
      release =>
        Effect.sync(() => {
          mounted = false;
          release();
          observation.reportChanged();
        }),
    );

    void Effect.runPromiseExit(session.run(Effect.scoped(Effect.andThen(scoped, Effect.never))), { signal: controller.signal });

    return {
      getQuota(key) {
        observation.reportObserved();
        const result = mounted && !controller.signal.aborted && session.active ? session.registry.get(retainedQuotas) : null;
        const value = result ? Option.getOrUndefined(AsyncResult.value(result))?.[key] : undefined;

        return value ?? DEFAULT_QUOTAS[key];
      },
      release: () => controller.abort(),
    };
  }
}
