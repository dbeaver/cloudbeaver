/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { serverConfigurationState } from '@cloudbeaver/core-root/ServerConfiguration/state/serverConfigurationState.js';
import type { AiEngineInfo } from '@cloudbeaver/core-sdk';
import { GetEnginesGraphQLGroup, GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { LoadingError } from '@cloudbeaver/core-utils';
import { Cause, Effect, Exit } from 'effect';
import { GraphQLClient } from 'effect/graphql';
import { Atom } from 'effect/reactivity';

export type EngineInfo = AiEngineInfo;

const client = GraphQLClient.make(GetEnginesGraphQLGroup);
export const aiEngineAdmission = Atom.make(get => {
  const configuration = get(serverConfigurationState);
  const transport = get(sessionGraphQLTransport);

  return configuration && transport ? { configuration, transport, revision: get(configuration.revision) } : null;
}).pipe(Atom.keepAlive);

type Admission = NonNullable<Atom.Type<typeof aiEngineAdmission>>;
export type AIEngineDescriptors = readonly Readonly<EngineInfo>[];

interface CatalogSnapshot {
  readonly rows: AIEngineDescriptors;
  readonly loaded: boolean;
  readonly fresh: boolean;
  readonly loading: boolean;
  readonly failure: LoadingError | null;
}

interface CatalogRecord extends CatalogSnapshot {
  readonly admission: Admission;
}

export const emptyAIEngineCatalog: CatalogSnapshot = { rows: Object.freeze([]), loaded: false, fresh: false, loading: false, failure: null };
const record = Atom.make<CatalogRecord | null>(null).pipe(Atom.keepAlive);

export const aiEngineCatalog = Atom.make(get => {
  const admission = get(aiEngineAdmission);
  const previous = get(record);

  if (!admission || !previous || previous.admission.transport !== admission.transport) {
    return emptyAIEngineCatalog;
  }

  return previous.admission === admission ? previous : { ...emptyAIEngineCatalog, rows: previous.rows, loaded: previous.loaded };
});

interface Flight {
  readonly admission: Admission;
  readonly promise: Promise<void>;
  readonly cancel: () => void;
}

const flights = new WeakMap<EffectSession, Flight>();

export interface IAIEngineRead {
  readonly assertCurrent: () => void;
  readonly load: (force?: boolean) => Promise<void>;
}

export function captureAIEngineRead(session: EffectSession, admitted: () => boolean): IAIEngineRead {
  const { registry } = session;
  const admission = session.active && admitted() ? registry.get(aiEngineAdmission) : null;
  const current = () => session.active && admitted() && registry.get(aiEngineAdmission) === admission;
  const assertCurrent = () => {
    if (!admission || !current()) {
      throw new Error('The AI engine catalog read was superseded');
    }
  };

  function load(force = false): Promise<void> {
    if (!admission || !current()) {
      return Promise.reject(new Error('The AI engine catalog session is unavailable'));
    }

    const pending = flights.get(session);

    if (pending?.admission === admission) {
      return pending.promise;
    }

    const previous = registry.get(aiEngineCatalog);

    if (!force && previous.failure) {
      return Promise.reject(previous.failure);
    }

    if (!force && previous.fresh) {
      return Promise.resolve();
    }

    const controller = new AbortController();
    const waiting = { ...previous, admission, fresh: false, loading: true, failure: null };
    const request = Effect.gen(function* readAIEngineCatalog() {
      yield* Effect.yieldNow;
      yield* Effect.try(assertCurrent);

      if (!force) {
        registry.set(record, waiting);
      }

      const outcome = yield* Effect.exit(
        Effect.gen(function* fetchAIEngines() {
          yield* Effect.try(assertCurrent);
          const configuration = yield* Atom.get(admission.configuration.query);
          yield* force && configuration._tag === 'Failure' && !configuration.waiting
            ? admission.configuration.refreshSnapshot
            : admission.configuration.readSnapshot;

          yield* Effect.try(assertCurrent);

          return yield* client.pipe(
            Effect.flatMap(api => api.getEngines()),
            Effect.provide(admission.transport.protocolLayer),
            Effect.provideService(GraphQLRequestAdmission, { enter: assertCurrent }),
          );
        }),
      );

      yield* Effect.try(assertCurrent);
      flights.delete(session);

      if (Exit.isFailure(outcome)) {
        const failure = new LoadingError(
          () => {
            if (current() && registry.get(aiEngineCatalog).failure === failure) {
              void load(true).catch(() => {});
            }
          },
          undefined,
          { cause: Cause.squash(outcome.cause) },
        );

        registry.set(record, { ...previous, admission, fresh: false, loading: false, failure });

        return yield* Effect.fail(failure);
      }

      const rows = Object.freeze((outcome.value.engines ?? []).map(engine => Object.freeze({ ...engine, icon: engine.icon ?? undefined })));
      registry.set(record, { admission, rows, loaded: true, fresh: true, loading: false, failure: null });
      yield* Effect.try(assertCurrent);
    });

    const promise = Effect.runPromise(session.run(request), { signal: controller.signal }).finally(() => {
      if (flights.get(session)?.promise === promise) {
        flights.delete(session);
      }
    });

    flights.set(session, { admission, promise, cancel: () => controller.abort() });
    pending?.cancel();

    if (force) {
      // Clear a recorded failure before the error boundary remounts its children.
      registry.set(record, waiting);
    }

    return promise;
  }

  return { assertCurrent, load };
}
