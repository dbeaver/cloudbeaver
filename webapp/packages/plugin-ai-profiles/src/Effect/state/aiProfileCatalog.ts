/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { readActiveUser } from '@cloudbeaver/core-authentication/Effect/state/ActiveUserQuery.js';
import { activeUserSnapshot } from '@cloudbeaver/core-authentication/Effect/state/activeUserState.js';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { serverConfigurationState } from '@cloudbeaver/core-root/ServerConfiguration/state/serverConfigurationState.js';
import type { AiConfigurationProfileInfo } from '@cloudbeaver/core-sdk';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { Cause, Effect, Option } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';

import { type AIProfileDescriptor, readAIProfiles } from '../api/readAIProfiles.js';

export type AIProfile = AiConfigurationProfileInfo;

export class AIProfileCatalogSuperseded extends Error {}

type Profiles = readonly AIProfile[];
type CatalogResult = AsyncResult.AsyncResult<Profiles, unknown>;
const initial: CatalogResult = AsyncResult.initial();
const empty: Profiles = Object.freeze([]);
const revision = Atom.make(0).pipe(Atom.keepAlive);
const allRowsRevision = Atom.make(0).pipe(Atom.keepAlive);
const invalidatedProfiles = Atom.make<ReadonlySet<string>>(new Set<string>()).pipe(Atom.keepAlive);
const admission = Atom.make(get => {
  const transport = get(sessionGraphQLTransport);
  const configuration = get(serverConfigurationState);

  return transport && configuration
    ? { transport, configuration, revision: get(revision), all: get(allRowsRevision), config: get(configuration.revision) }
    : null;
}).pipe(Atom.keepAlive);

type Admission = NonNullable<Atom.Type<typeof admission>>;

interface CatalogRecord {
  readonly admission: Admission;
  readonly result: CatalogResult;
  readonly coverage: Admission | undefined;
}

const record = Atom.make<CatalogRecord | null>(null).pipe(Atom.keepAlive);

export const emptyAIProfileCatalog = {
  rows: empty,
  complete: false,
  fresh: false,
  loading: false,
  failure: null,
  isProfileFresh: (): boolean => false,
} as const;

export const aiProfileCatalog = Atom.make(get => {
  const target = get(admission);
  const entry = get(record);

  if (!target || !entry || entry.admission.transport !== target.transport) {
    return emptyAIProfileCatalog;
  }

  const current = entry.admission === target;
  const result = entry.result;
  const invalidated = get(invalidatedProfiles);
  const coverage = entry.coverage;
  const coversCurrentConfiguration =
    coverage?.configuration === target.configuration && coverage.config === target.config && coverage.all === target.all;

  return {
    rows: Option.getOrElse(AsyncResult.value(result), () => empty),
    complete: coverage !== undefined,
    fresh: current && coversCurrentConfiguration && invalidated.size === 0 && result._tag === 'Success' && !result.waiting,
    loading: current && result.waiting,
    failure: current && result._tag === 'Failure' && !result.waiting ? result : null,
    isProfileFresh: (profileId: string) => coversCurrentConfiguration && !invalidated.has(profileId),
  };
}).pipe(Atom.keepAlive);

interface Flight {
  readonly admission: Admission;
  readonly promise: Promise<Profiles>;
  readonly cancel: () => void;
}

const flights = new WeakMap<EffectSession, Flight>();

export function loadAIProfileCatalog(session: EffectSession, admitted: () => boolean, force: boolean): Promise<Profiles> {
  const { registry } = session;
  const target = admitted() ? registry.get(admission) : null;

  if (!target) {
    return Promise.reject(new AIProfileCatalogSuperseded('The AI profile catalog session is unavailable'));
  }

  const pending = flights.get(session);

  if (pending?.admission === target) {
    return pending.promise;
  }

  const previous = registry.get(aiProfileCatalog);

  if (!force && previous.fresh) {
    return Promise.resolve(previous.rows);
  }

  if (!force && previous.failure) {
    return Promise.reject(Cause.squash(previous.failure.cause));
  }

  const controller = new AbortController();
  const current = () => !controller.signal.aborted && admitted() && registry.get(admission) === target;
  const enter = () => {
    if (!current()) {
      throw new AIProfileCatalogSuperseded('The AI profile catalog read was superseded');
    }
  };

  const previousRecord = registry.get(record);
  const previousResult = previousRecord?.result ?? initial;
  const coverage = previousRecord?.coverage;
  const loading = { admission: target, result: AsyncResult.waiting(previousResult), coverage };
  const request = Effect.gen(function* readProfileCatalog() {
    yield* Effect.yieldNow;
    yield* Effect.try(enter);

    if (!force) {
      registry.set(record, loading);
    }

    yield* Effect.try(enter);
    const configuration = yield* Atom.get(target.configuration.query);

    yield* force && configuration._tag === 'Failure' && !configuration.waiting
      ? target.configuration.refreshSnapshot
      : target.configuration.readSnapshot;

    yield* Effect.try(enter);
    yield* readActiveUser(session, force && registry.get(activeUserSnapshot).failed);
    yield* Effect.try(enter);

    return yield* readAIProfiles.pipe(Effect.provide(target.transport.protocolLayer), Effect.provideService(GraphQLRequestAdmission, { enter }));
  });

  const promise = Effect.runPromise(session.run(request), { signal: controller.signal })
    .then(
      ({ profiles }) => {
        enter();
        const rows = Object.freeze([...new Map(profiles.map(row => [row.id, toDescriptor(row)])).values()]);
        flights.delete(session);
        Atom.batch(() => {
          registry.set(invalidatedProfiles, new Set<string>());
          registry.set(record, { admission: target, result: AsyncResult.success(rows), coverage: target });
        });

        enter();

        return rows;
      },
      cause => {
        enter();
        flights.delete(session);
        registry.set(record, {
          admission: target,
          result: AsyncResult.failureWithPrevious(Cause.fail(cause), { previous: Option.some(previousResult) }),
          coverage,
        });

        throw cause;
      },
    )
    .finally(() => {
      if (flights.get(session)?.promise === promise) {
        flights.delete(session);
      }
    });

  flights.set(session, { admission: target, promise, cancel: () => controller.abort() });
  pending?.cancel();

  if (force) {
    registry.set(record, loading);
  }

  return promise;
}

export function invalidateAIProfileCatalog(session: EffectSession, profileId?: string): void {
  updateCatalog(session, profileId);
}

export function publishAIProfile(session: EffectSession, received: AIProfile): void {
  const descriptor = toDescriptor(received);

  updateCatalog(session, descriptor.id, rows => {
    const index = rows.findIndex(row => row.id === descriptor.id);
    return index === -1 ? [...rows, descriptor] : rows.with(index, descriptor);
  });
}

export function removeAIProfile(session: EffectSession, profileId: string): void {
  updateCatalog(session, profileId, rows => rows.filter(row => row.id !== profileId));
}

function updateCatalog(session: EffectSession, profileId: string | undefined, patch?: (rows: Profiles) => Profiles): void {
  if (!session.active) {
    return;
  }

  const { registry } = session;
  const previous = registry.get(aiProfileCatalog);
  const pending = flights.get(session);
  pending?.cancel();

  Atom.batch(() => {
    registry.update(revision, value => value + 1);

    if (profileId === undefined) {
      registry.update(allRowsRevision, value => value + 1);
      registry.set(invalidatedProfiles, new Set<string>());
    } else {
      registry.update(invalidatedProfiles, previous => {
        const keys = new Set(previous);

        if (patch) {
          keys.delete(profileId);
        } else {
          keys.add(profileId);
        }

        return keys;
      });
    }

    const target = registry.get(admission);

    if (target && patch) {
      const rows = Object.freeze(patch(previous.rows));
      const entry = registry.get(record);
      registry.set(record, {
        admission: previous.fresh ? target : (entry?.admission ?? target),
        result: AsyncResult.success(rows),
        coverage: entry?.coverage,
      });
    }
  });
}

function toDescriptor(profile: AIProfileDescriptor | AIProfile): AIProfile {
  return Object.freeze({
    id: profile.id,
    isDefault: profile.isDefault,
    name: profile.name,
    engineId: profile.engineId,
    global: profile.global,
    credentialsSaved: profile.credentialsSaved,
    accountAuthentication: profile.accountAuthentication,
    deviceAuthorizationAvailable: profile.deviceAuthorizationAvailable,
    accountProvider: profile.accountProvider ?? undefined,
    tokenSaved: profile.tokenSaved,
    account: profile.account ? Object.freeze({ email: profile.account.email ?? undefined }) : undefined,
  });
}
