/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type Context, Effect } from 'effect';
import { type AsyncResult, Atom } from 'effect/reactivity';

import type { ServerQuotas } from '../domain/ServerQuotas.js';
import type { EffectSessionWork } from '../lifecycle/createScopedWork.js';
import { configurationDependentQuery } from './configurationDependentQuery.js';

export type ServerResourceQuotas = Effect.Success<ReturnType<ServerQuotas['Service']['readFresh']>>;
export const serverQuotasQuery = Atom.make<Atom.Atom<AsyncResult.AsyncResult<ServerResourceQuotas, unknown>> | null>(null).pipe(Atom.keepAlive);

export function initializeServerQuotas(service: Context.Service.Shape<typeof ServerQuotas>, work: EffectSessionWork) {
  return Effect.gen(function* bindServerQuotas() {
    const query = yield* configurationDependentQuery(work, service.readFresh);
    yield* Effect.acquireRelease(Atom.set(serverQuotasQuery, query), () => Atom.set(serverQuotasQuery, null));
  });
}
