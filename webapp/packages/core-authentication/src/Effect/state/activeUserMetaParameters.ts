/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { SessionExpireService } from '@cloudbeaver/core-root';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { Effect, Layer } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';

import { AuthenticationApi } from '../api/AuthenticationApi.js';
import { ActiveUser } from '../domain/ActiveUser.js';
import { activeUserMetadataRevision, activeUserSnapshot } from './activeUserState.js';

type UserParameters = Readonly<Record<string, unknown>>;
type Query = Atom.Atom<AsyncResult.AsyncResult<UserParameters, unknown>>;

const empty: UserParameters = Object.freeze({});
export const emptyUserMetaParameters: Query = Atom.make(AsyncResult.success(empty));
const queries = new WeakMap<EffectSession, Map<string, Query>>();
const capability = ActiveUser.layer.pipe(Layer.provide(AuthenticationApi.layer));
const identity = Atom.map(activeUserSnapshot, ({ fresh, user }) => (fresh && user?.isAnonymous === false ? user.userId : undefined));

export function activeUserMetaParameters(session: EffectSession, userId: string, expiry: Pick<SessionExpireService, 'expired'>): Query {
  let entries = queries.get(session);

  if (!entries) {
    entries = new Map();
    queries.set(session, entries);
  }

  const existing = entries.get(userId);

  if (existing) {
    return existing;
  }

  const query = Atom.make(get => {
    const version = get(activeUserMetadataRevision);
    const transport = get(sessionGraphQLTransport);

    if (get.registry !== session.registry || !session.active || expiry.expired || !transport || get(identity) !== userId) {
      return Effect.succeed(empty);
    }

    const current = () =>
      session.active &&
      !expiry.expired &&
      session.registry.get(sessionGraphQLTransport) === transport &&
      session.registry.get(activeUserMetadataRevision) === version &&
      session.registry.get(identity) === userId;

    const enter = () => {
      if (!current()) {
        throw new Error('The active user profile read was superseded');
      }
    };

    return session.run(
      Effect.gen(function* readUserMetaParameters() {
        yield* Effect.try(enter);
        const response = yield* Effect.flatMap(ActiveUser, user => user.readMetaParametersFresh());
        yield* Effect.try(enter);

        if (response?.userId !== userId) {
          return yield* Effect.fail(new Error('The active user profile response did not match the requested user'));
        }

        const value = response.metaParameters;

        return value && typeof value === 'object' && !Array.isArray(value) ? (value as UserParameters) : empty;
      }).pipe(Effect.provide(capability), Effect.provide(transport.protocolLayer), Effect.provideService(GraphQLRequestAdmission, { enter })),
    );
  });

  entries.set(userId, query);

  return query;
}
