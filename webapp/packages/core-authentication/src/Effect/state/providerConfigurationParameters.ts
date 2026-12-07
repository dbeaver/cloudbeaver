/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { EAdminPermission } from '@cloudbeaver/core-root';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { serverSessionState } from '@cloudbeaver/core-root/Effect/state/serverSessionState.js';
import type { AuthProviderConfigurationParametersFragment } from '@cloudbeaver/core-sdk';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { Effect, Layer } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';

import { AuthenticationApi } from '../api/AuthenticationApi.js';
import { AuthenticationProviders } from '../domain/AuthenticationProviders.js';

interface IParameterSnapshot {
  readonly parameters: readonly AuthProviderConfigurationParametersFragment[];
  readonly isCurrent: () => boolean;
}

type Query = Atom.Atom<AsyncResult.AsyncResult<IParameterSnapshot, unknown>>;

const capability = AuthenticationProviders.layer.pipe(Layer.provide(AuthenticationApi.layer));
const queries = new WeakMap<EffectSession, (providerId: string) => Query>();
const empty: IParameterSnapshot = { parameters: Object.freeze([]), isCurrent: () => false };
export const emptyProviderConfigurationParameters: Query = Atom.make(AsyncResult.success(empty));

export function providerConfigurationParameters(session: EffectSession, providerId: string): Query {
  let entries = queries.get(session);

  if (!entries) {
    entries = Atom.family(id => createQuery(session, id));
    queries.set(session, entries);
  }

  return entries(providerId);
}

export async function readProviderConfigurationParameters(session: EffectSession | undefined, providerId: string): Promise<IParameterSnapshot> {
  if (!session?.active || !providerId) {
    throw new Error('The authentication provider parameter read has no active session or provider');
  }

  const query = providerConfigurationParameters(session, providerId);
  const previous = session.registry.get(query);

  if (previous._tag === 'Failure' && !previous.waiting) {
    const permissions = session.registry.get(serverSessionState)?.permissions;

    if (permissions) {
      const snapshot = session.registry.get(permissions.snapshot);

      if (!snapshot.synchronizationRequired && snapshot.result._tag === 'Failure' && !snapshot.result.waiting) {
        await Effect.runPromise(session.run(permissions.refreshSnapshot));
      }
    }

    if (!session.active) {
      throw new Error('The authentication provider parameter read is no longer admitted');
    }

    session.registry.refresh(query);
  }

  const result = await Effect.runPromise(session.run(Atom.getResult(query, { suspendOnWaiting: true })));

  if (!result.isCurrent()) {
    throw new Error('The authentication provider parameter read is no longer admitted');
  }

  return result;
}

function createQuery(session: EffectSession, providerId: string): Query {
  const synchronization = Atom.make(get => {
    const state = get(serverSessionState);

    return state ? get(state.permissions.snapshot).synchronizationRequired : false;
  });

  return Atom.make(get => {
    const state = get(serverSessionState);
    const transport = get(sessionGraphQLTransport);

    if (get.registry !== session.registry || !session.active || !state || !transport) {
      return Effect.succeed(empty);
    }

    const revision = get(state.revision);
    const permissionRevision = get(state.permissions.revision);

    if (get(synchronization)) {
      return Effect.succeed(empty);
    }

    const isCurrent = () => {
      const { registry } = session;

      if (
        !session.active ||
        registry.get(serverSessionState) !== state ||
        registry.get(sessionGraphQLTransport) !== transport ||
        registry.get(state.revision) !== revision ||
        registry.get(state.permissions.revision) !== permissionRevision
      ) {
        return false;
      }

      const permissions = registry.get(state.permissions.snapshot);

      return !permissions.outdated && permissions.grants.includes(EAdminPermission.admin);
    };

    const enter = () => {
      if (!isCurrent()) {
        throw new Error('The authentication provider parameter read is no longer admitted');
      }
    };

    return session.run(
      Effect.gen(function* readProviderParameters() {
        const grants = yield* state.permissions.readSnapshot;

        if (!grants.includes(EAdminPermission.admin)) {
          return empty;
        }

        yield* Effect.try(enter);
        const value = yield* Effect.flatMap(AuthenticationProviders, providers => providers.readConfigurationParametersFresh({ providerId })).pipe(
          Effect.provideService(GraphQLRequestAdmission, { enter }),
        );

        yield* Effect.try(enter);

        return {
          parameters: Object.freeze(structuredClone(value) as unknown as AuthProviderConfigurationParametersFragment[]),
          isCurrent,
        };
      }).pipe(Effect.provide(capability), Effect.provide(transport.protocolLayer)),
    );
  });
}
