/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { sessionPermissionPresentation } from '@cloudbeaver/core-root/Effect/state/sessionPermissionPresentation.js';
import { uuid } from '@cloudbeaver/core-utils';
import { Effect, Option } from 'effect';
import { Atom } from 'effect/reactivity';

import { getRmResourceKey } from '../domain/resourceManagerPaths.js';
import { ResourceManagerSuperseded } from '../domain/ResourceManagerPublication.js';
import { resourceManagerTask } from '../operation/ResourceManagerOperation.js';
import { captureResourceManager } from './captureResourceManager.js';
import { resourceManagerBindings } from './resourceManagerBindings.js';

export const resourceProjectRoots = Atom.family((session: EffectSession) =>
  Atom.family((key: string) => {
    const paths = JSON.parse(key) as string[];
    const reads = paths.map(path => ({ kind: 'item' as const, path }));
    const revision = Atom.make(0);
    const watch = Atom.make(get => {
      const binding = get(resourceManagerBindings);

      if (!binding || !session.active || get.registry !== session.registry || !paths.length) {
        return null;
      }

      const { inventory } = binding;
      const id = uuid();
      inventory.use(id, paths);
      const stop = inventory.subscribe(() => {
        if (session.active) {
          session.registry.update(revision, n => n + 1);
        }
      });

      get.addFinalizer(() => {
        stop();
        inventory.free(id);
      });

      return binding;
    });

    return Atom.make(get => {
      const binding = get(watch);
      const permissions = get(sessionPermissionPresentation);
      const inputs = permissions && Option.getOrUndefined(get(permissions.inputs));
      get(revision);

      if (!binding || !inputs || !session.active || inputs.isExpired()) {
        return null;
      }

      const { inventory, navigation } = binding;
      const identities = paths.map(getRmResourceKey);
      const partitions = identities.map(({ projectId }) => navigation.projectPartition(projectId));

      if (partitions.some(partition => !partition)) {
        return null;
      }

      const current = () =>
        session.active &&
        !inputs.isExpired() &&
        session.registry.get(resourceManagerBindings) === binding &&
        identities.every(
          ({ projectId }, index) => navigation.projectPartition(projectId)?.projectIncarnation === partitions[index]?.projectIncarnation,
        );

      const load = (refresh: boolean) =>
        session.run(
          Effect.acquireUseRelease(
            Effect.try(() =>
              captureResourceManager(
                session,
                identities,
                identities.map((_, index) => index),
                current,
              ),
            ),
            ({ origin, service }) =>
              resourceManagerTask(async signal => {
                const read = async () => {
                  const changed = await inventory.read(reads, null, refresh, false, service, origin, signal, () => Promise.resolve(current()));

                  if (changed?.length) {
                    origin.publish(() => inventory.publishProjectRoots(changed));
                  }
                };

                try {
                  await read();
                } catch (error) {
                  if (!(error instanceof ResourceManagerSuperseded) || signal.aborted || !current() || !origin.isReadSuperseded()) {
                    throw error;
                  }

                  origin.restartRead();
                  await read();
                }
              }),
            ({ origin }) => Effect.sync(() => origin.release()),
          ),
        );

      return {
        current,
        load,
        loading: reads.some(read => inventory.isLoading(read)),
        fresh: reads.every(read => inventory.isFresh(read, false)),
        error: reads.map(read => inventory.error(read, false)).find(error => error !== null),
      };
    });
  }),
);
