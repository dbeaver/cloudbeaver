/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { Effect, type Scope } from 'effect';
import { Atom } from 'effect/reactivity';

import type { IConnectionInfoParams } from '../../CONNECTION_INFO_PARAM_SCHEMA.js';
import type { IObjectContainerParams, IStructContainers } from '../../ConnectionContainer.js';
import { readStructContainers } from '../compatibility/readStructContainers.js';
import { hasConnectionAccess } from './admitConnectionOperation.js';
import { connectionRowIdentity, connectionRowSnapshot } from './ConnectionRows.js';
import { type IConnectionMetadataEntry, type IConnectionMetadataQuery, makeConnectionMetadataQuery } from './makeConnectionMetadataQuery.js';

type Containers = IStructContainers | undefined;
type Entry = IConnectionMetadataEntry<Containers>;
type InvalidateNodes = (matches: (key: IConnectionInfoParams, value: Containers) => boolean) => void;

const directory = Atom.make<((key: IObjectContainerParams) => Entry) | null>(null).pipe(Atom.keepAlive);

export function connectionContainers(session: EffectSession, key: IObjectContainerParams): Entry | undefined {
  return session.active ? session.registry.get(directory)?.(key) : undefined;
}

export function bindConnectionContainers(
  session: EffectSession,
  observe: (invalidate: InvalidateNodes) => () => void,
): Effect.Effect<void, never, Scope.Scope> {
  return Effect.gen(function* bindContainers() {
    const { registry } = session;
    const entries = new Map<string, { key: IConnectionInfoParams; entry: Entry }>();
    const catalogs = new Map<string | undefined, IConnectionMetadataQuery<Containers>>();
    const subscriptions = new Set<() => void>();
    const invalidate: InvalidateNodes = matches => {
      if (session.active) {
        for (const { key, entry } of entries.values()) {
          const result = registry.get(entry.snapshot);

          if (matches(key, result._tag === 'Success' ? result.value : undefined)) {
            entry.invalidate();
          }
        }
      }
    };

    const acquire = ({ projectId, connectionId, catalogId: requested }: IObjectContainerParams): Entry => {
      const catalogId = requested || undefined;
      const key = { projectId, connectionId };
      const id = JSON.stringify([projectId, connectionId, catalogId]);
      const previous = entries.get(id);

      if (previous) {
        return previous.entry;
      }

      let catalog = catalogs.get(catalogId);

      if (!catalog) {
        catalog = makeConnectionMetadataQuery<Containers, unknown>(undefined, (transport, connection, enter) =>
          Effect.suspend(() => {
            const row = connectionRowSnapshot(connectionRowIdentity(connection));
            const admitted = () => hasConnectionAccess(session) && registry.get(row)?.connected === true;

            if (!admitted()) {
              return Effect.succeed(undefined);
            }

            const check = () => {
              enter();

              if (!admitted()) {
                throw new Error('The structure containers connection is no longer admitted');
              }
            };

            return readStructContainers(transport, { ...connection, catalogId }, check).pipe(Effect.tap(() => Effect.try(check)));
          }),
        );

        catalogs.set(catalogId, catalog);
      }

      const entry = catalog.entry(session, key);
      const row = connectionRowSnapshot(connectionRowIdentity(key));
      let connected = registry.get(row)?.connected;
      entries.set(id, { key, entry });
      subscriptions.add(
        registry.subscribe(row, next => {
          if (!session.active) {
            return;
          }

          const before = connected;
          connected = next?.connected;

          if (
            (before && connected === false) ||
            (connected && (before === false || (before === undefined && registry.get(entry.snapshot)._tag === 'Failure')))
          ) {
            entry.invalidate();
          }
        }),
      );

      return entry;
    };

    yield* Effect.acquireRelease(
      Effect.sync(() => observe(invalidate)),
      stop => Effect.sync(stop),
    );

    yield* Effect.acquireRelease(
      Effect.sync(() => registry.set(directory, acquire)),
      () =>
        Effect.sync(() => {
          registry.set(directory, null);

          for (const stop of subscriptions) {
            stop();
          }

          subscriptions.clear();
          entries.clear();
          catalogs.clear();
        }),
    );
  });
}
