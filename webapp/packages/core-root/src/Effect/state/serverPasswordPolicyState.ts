/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type Context, Effect } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';

import { serverConfigurationState } from '../../ServerConfiguration/state/serverConfigurationState.js';
import type { ServerPasswordPolicy } from '../domain/ServerPasswordPolicy.js';
import type { EffectSession } from '../lifecycle/EffectSession.js';
import type { EffectSessionWork } from '../lifecycle/createScopedWork.js';
import { configurationDependentQuery } from './configurationDependentQuery.js';

export type PasswordPolicy = Effect.Success<ReturnType<ServerPasswordPolicy['Service']['readFresh']>>;
type PolicyResult = AsyncResult.AsyncResult<PasswordPolicy, unknown>;

export const emptyServerPasswordPolicy = Atom.make<PolicyResult>(AsyncResult.initial());
export const serverPasswordPolicyQuery = Atom.make<Atom.Atom<PolicyResult> | null>(null).pipe(Atom.keepAlive);

export function initializeServerPasswordPolicy(service: Context.Service.Shape<typeof ServerPasswordPolicy>, work: EffectSessionWork) {
  return Effect.gen(function* bindServerPasswordPolicy() {
    const query = yield* configurationDependentQuery(work, service.readFresh);
    yield* Effect.acquireRelease(Atom.set(serverPasswordPolicyQuery, Atom.keepAlive(query)), () => Atom.set(serverPasswordPolicyQuery, null));
  });
}

export async function readServerPasswordPolicy(session: EffectSession, retry = false, signal?: AbortSignal): Promise<PasswordPolicy> {
  signal?.throwIfAborted();
  const query = session.active ? session.registry.get(serverPasswordPolicyQuery) : null;

  if (!query) {
    throw new Error('The password policy session is unavailable');
  }

  return Effect.runPromise(
    session.run(
      Effect.gen(function* readCapturedPasswordPolicy() {
        if (retry) {
          const configuration = yield* Atom.get(serverConfigurationState);

          if (configuration && (yield* Atom.get(configuration.query))._tag === 'Failure') {
            yield* configuration.refreshSnapshot;
          }

          const result = yield* Atom.get(query);

          if (result._tag === 'Failure' && !result.waiting) {
            yield* Atom.refresh(query);
          }
        }

        return yield* Atom.getResult(query, { suspendOnWaiting: true });
      }),
    ),
    { signal },
  );
}
