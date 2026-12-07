/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { EAdminPermission, serverSessionState } from '@cloudbeaver/core-root';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import type { AiEngineConfig, ConditionType, IObjectPropertyInfo, ObjectPropertyLength } from '@cloudbeaver/core-sdk';
import { getEngineModels, getEngineProperties, GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { Effect } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';
import { Atom } from 'effect/reactivity';

const client = GraphQLClient.make(GraphQLGroup.make(getEngineProperties, getEngineModels));
const binding = Atom.make(get => {
  const permissions = get(serverSessionState)?.permissions;
  const transport = get(sessionGraphQLTransport);

  return permissions && transport ? { permissions, transport, revision: get(permissions.revision) } : null;
}).pipe(Atom.keepAlive);

type Binding = NonNullable<Atom.Type<typeof binding>>;
type PermissionSnapshot = Atom.Type<Binding['permissions']['snapshot']>;
type Receipt = PermissionSnapshot['result'];
type Rows = readonly IObjectPropertyInfo[];
export type AIEngineModel = getEngineModels.Result['models'][number];
type Entry = { readonly owner: Binding; readonly receipt: Receipt; readonly rows: Rows };

interface IAIEngineDescriptorRead {
  current(): boolean;
  load(engineId: string): Promise<Rows>;
  loadProperties(engineId: string, profileId: string): Promise<Rows>;
  loadModels(engineId: string, profileId: string | undefined, settings: AiEngineConfig): Promise<readonly AIEngineModel[]>;
}

const records = Atom.make(new Map<string, Entry>()).pipe(Atom.keepAlive);
const flights = new WeakMap<EffectSession, Map<string, { binding: Binding; promise: Promise<Rows> }>>();

const admitted = (snapshot: PermissionSnapshot) =>
  !snapshot.outdated && !snapshot.synchronizationRequired && snapshot.grants.includes(EAdminPermission.admin);

export const aiEngineDescriptors = Atom.make(get => {
  const owner = get(binding);
  const entries = get(records);
  const snapshot = owner && get(owner.permissions.snapshot);
  const visible = new Map<string, Rows>();

  if (owner && snapshot && admitted(snapshot)) {
    for (const [engineId, entry] of entries) {
      if (entry.owner === owner && entry.receipt === snapshot.result) {
        visible.set(engineId, entry.rows);
      }
    }
  }

  return visible;
});

function toProperties(properties: getEngineProperties.Result['properties']): Rows {
  return properties.map(property => ({
    ...property,
    length: property.length as ObjectPropertyLength,
    features: [...property.features],
    validValues: property.validValues?.slice(),
    conditions: property.conditions?.map(condition => ({ ...condition, conditionType: condition.conditionType as ConditionType })),
  }));
}

export function captureAIEngineDescriptors(session: EffectSession, active: () => boolean): IAIEngineDescriptorRead {
  const { registry } = session;
  const owner = registry.get(binding);
  let receipt: Receipt | undefined;
  const current = () => {
    if (!owner || !active() || !session.active || registry.get(binding) !== owner) {
      return false;
    }

    const snapshot = registry.get(owner.permissions.snapshot);

    return !snapshot.synchronizationRequired && (!receipt || (admitted(snapshot) && snapshot.result === receipt));
  };

  function request<A, E>(operation: (api: Effect.Success<typeof client>) => Effect.Effect<A, E>, publish: (value: A, receipt: Receipt) => void) {
    return Effect.runPromise(
      session.run(
        Effect.gen(function* readEngineDescriptor() {
          if (!owner || !current()) {
            return yield* Effect.fail(new Error('The AI engine descriptor session is unavailable'));
          }

          yield* owner.permissions.readSnapshot;
          const evidence = registry.get(owner.permissions.snapshot);
          const enter = () => {
            const snapshot = registry.get(owner.permissions.snapshot);

            if (!current() || snapshot.result !== evidence.result || !admitted(snapshot)) {
              throw new Error('The AI engine descriptor request is no longer admitted');
            }
          };

          yield* Effect.try(enter);
          const result = yield* client.pipe(
            Effect.flatMap(operation),
            Effect.provide(owner.transport.protocolLayer),
            Effect.provideService(GraphQLRequestAdmission, { enter }),
          );

          yield* Effect.try(() => {
            enter();
            receipt = evidence.result;
            publish(result, evidence.result);
          });

          return result;
        }),
      ),
    );
  }

  return {
    current,
    load(engineId: string): Promise<Rows> {
      const cached = current() ? registry.get(aiEngineDescriptors).get(engineId) : undefined;

      if (cached && owner) {
        receipt = registry.get(owner.permissions.snapshot).result;
        return Promise.resolve(cached);
      }

      let pending = flights.get(session);

      if (!pending) {
        pending = new Map();
        flights.set(session, pending);
      }

      const prior = pending.get(engineId);

      if (prior && prior.binding === owner) {
        return prior.promise.then(rows => {
          if (!current() || registry.get(aiEngineDescriptors).get(engineId) !== rows) {
            throw new Error('The AI engine descriptor read was superseded');
          }

          receipt = registry.get(owner.permissions.snapshot).result;

          return rows;
        });
      }

      const promise = request(
        api => api.getEngineProperties({ engineId }).pipe(Effect.map(result => toProperties(result.properties))),
        (rows, receipt) => {
          registry.update(records, entries => new Map([...entries, [engineId, { owner: owner!, receipt, rows }]]));
        },
      ).finally(() => {
        if (pending.get(engineId)?.promise === promise) {
          pending.delete(engineId);
        }
      });

      if (owner) {
        pending.set(engineId, { binding: owner, promise });
      }

      return promise;
    },
    loadProperties(engineId: string, profileId: string): Promise<Rows> {
      return request(
        api => api.getEngineProperties({ engineId, profileId }).pipe(Effect.map(result => toProperties(result.properties))),
        () => {},
      );
    },
    loadModels(engineId: string, profileId: string | undefined, settings: AiEngineConfig): Promise<readonly AIEngineModel[]> {
      return request(
        api => api.getEngineModels({ engineId, profileId, settings }).pipe(Effect.map(result => result.models)),
        () => {},
      );
    },
  };
}
