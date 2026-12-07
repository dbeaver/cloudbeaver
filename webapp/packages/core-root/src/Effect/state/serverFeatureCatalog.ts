/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { GraphQLRequestAdmission } from '@cloudbeaver/core-sdk/effect';
import { Cause, type Context, Effect, Option } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';

import { EAdminPermission } from '../../EAdminPermission.js';
import { serverConfigurationState } from '../../ServerConfiguration/state/serverConfigurationState.js';
import type { ServerFeatures } from '../domain/ServerFeatures.js';
import type { EffectSession } from '../lifecycle/EffectSession.js';
import { serverSessionState } from './serverSessionState.js';

type Features = Effect.Success<ReturnType<ServerFeatures['Service']['readFresh']>>;
export type ApplicationFeature = Features[number];
type Result = AsyncResult.AsyncResult<Features, unknown>;
const empty: Features = Object.freeze([]);
const initial: Result = AsyncResult.initial();
const service = Atom.make<Context.Service.Shape<typeof ServerFeatures> | null>(null).pipe(Atom.keepAlive);
const binding = Atom.make(get => {
  const configuration = get(serverConfigurationState);
  const server = get(serverSessionState);
  const catalog = get(service);

  return configuration && server && catalog
    ? { configuration, server, catalog, configurationRevision: get(configuration.revision), permissionRevision: get(server.permissions.revision) }
    : null;
}).pipe(Atom.keepAlive);

type Binding = NonNullable<Atom.Type<typeof binding>>;
type FeatureRecord = { owner: Binding; result: Result };
const record = Atom.make<FeatureRecord | null>(null).pipe(Atom.keepAlive);
const flights = new WeakMap<EffectSession, { owner: Binding; read: Promise<Features> }>();

function compatibleResult(owner: Binding, accepted: FeatureRecord | null): Result {
  if (!accepted) {
    return initial;
  }

  const previous = accepted.owner;

  if (previous === owner) {
    return accepted.result;
  }

  if (
    previous.catalog !== owner.catalog ||
    previous.configuration !== owner.configuration ||
    previous.server !== owner.server ||
    previous.permissionRevision !== owner.permissionRevision
  ) {
    return initial;
  }

  return Option.match(AsyncResult.value(accepted.result), { onNone: () => initial, onSome: features => AsyncResult.success(features) });
}

export const serverFeatureCatalog = Atom.make(get => {
  const owner = get(binding);
  const accepted = get(record);

  if (!owner) {
    return { features: empty, loaded: false, needsRead: false, result: initial };
  }

  const permissions = get(owner.server.permissions.snapshot);
  const allowed = permissions.grants.includes(EAdminPermission.admin);
  const mayRead = !permissions.synchronizationRequired && (permissions.outdated || allowed);
  const result = mayRead && accepted?.owner === owner ? accepted.result : initial;
  const visible = !permissions.outdated && allowed ? AsyncResult.value(compatibleResult(owner, accepted)) : Option.none<Features>();

  return {
    features: Option.getOrElse(visible, () => empty),
    loaded: Option.isSome(visible),
    needsRead: mayRead && result._tag === 'Initial',
    result,
  };
});

export function initializeServerFeatureCatalog(catalog: Context.Service.Shape<typeof ServerFeatures>) {
  return Effect.acquireRelease(Atom.set(service, catalog), () => Atom.set(service, null));
}

class FeatureCatalogSuperseded extends Error {}

export function readServerFeatures(session: EffectSession, locale: string, retry = false): Promise<Features> {
  const { registry } = session;
  const owner = session.active ? registry.get(binding) : null;

  if (!owner) {
    return Promise.reject(new FeatureCatalogSuperseded());
  }

  const permissions = owner.server.permissions;
  const permitted = () => {
    const snapshot = registry.get(permissions.snapshot);
    return !snapshot.outdated && !snapshot.synchronizationRequired && snapshot.grants.includes(EAdminPermission.admin);
  };
  const admission = registry.get(permissions.snapshot);

  if (admission.synchronizationRequired || (!admission.outdated && !permitted())) {
    return Promise.resolve(empty);
  }

  const pending = flights.get(session);

  if (pending?.owner === owner) {
    return pending.read;
  }

  const accepted = registry.get(record);
  const prior = compatibleResult(owner, accepted);

  if (accepted?.owner === owner && prior._tag === 'Success' && permitted()) {
    return Promise.resolve(prior.value);
  }

  if (prior._tag === 'Failure' && !retry) {
    return Promise.reject(Cause.squash(prior.cause));
  }

  const current = () => session.active && registry.get(binding) === owner;
  const assertCurrent = () => {
    if (!current()) {
      throw new FeatureCatalogSuperseded();
    }
  };
  const enter = () => {
    assertCurrent();

    if (!permitted()) {
      throw new FeatureCatalogSuperseded();
    }
  };

  const read = Promise.resolve().then(async () => {
    let dispatching = false;

    try {
      assertCurrent();
      registry.set(record, { owner, result: AsyncResult.waiting(prior) });
      const request = Effect.gen(function* readAdmittedFeatures() {
        const configurationResult = yield* Atom.get(owner.configuration.query);
        yield* retry && configurationResult._tag === 'Failure' ? owner.configuration.refreshSnapshot : owner.configuration.readSnapshot;
        yield* Effect.sync(assertCurrent);
        const sessionResult = yield* Atom.get(owner.server.query);
        yield* retry && sessionResult._tag === 'Failure' ? owner.server.refreshSnapshot(locale) : owner.server.readSnapshot(locale);
        yield* Effect.sync(assertCurrent);
        const permissionResult = yield* Atom.get(permissions.snapshot);

        if (permissionResult.synchronizationRequired) {
          return null;
        }

        yield* retry && permissionResult.result._tag === 'Failure' ? permissions.refreshSnapshot : permissions.readSnapshot;
        yield* Effect.sync(assertCurrent);

        if (!permitted()) {
          return null;
        }

        dispatching = true;
        return yield* owner.catalog.readFresh().pipe(Effect.provideService(GraphQLRequestAdmission, { enter }));
      });
      const features = await Effect.runPromise(session.run(request));
      assertCurrent();

      if (features === null || !permitted()) {
        registry.set(record, { owner, result: initial });
        return empty;
      }

      registry.set(record, { owner, result: AsyncResult.success(features) });

      return features;
    } catch (error) {
      if (!current()) {
        throw new FeatureCatalogSuperseded();
      }

      if (error instanceof FeatureCatalogSuperseded || (dispatching && !permitted())) {
        registry.set(record, { owner, result: initial });
        return empty;
      }

      registry.set(record, { owner, result: AsyncResult.failureWithPrevious(Cause.fail(error), { previous: Option.some(prior) }) });
      throw error;
    } finally {
      if (flights.get(session)?.read === read) {
        flights.delete(session);
      }
    }
  });
  flights.set(session, { owner, read });

  return read;
}
