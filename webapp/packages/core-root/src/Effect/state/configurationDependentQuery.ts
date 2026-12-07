/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { GraphQLRequestAdmission } from '@cloudbeaver/core-sdk/effect';
import { Effect } from 'effect';
import { Atom } from 'effect/reactivity';

import { serverConfigurationState } from '../../ServerConfiguration/state/serverConfigurationState.js';
import type { EffectSessionWork } from '../lifecycle/createScopedWork.js';

export function configurationDependentQuery<A, E>(work: EffectSessionWork, read: () => Effect.Effect<A, E>) {
  return Effect.gen(function* bindConfigurationDependentQuery() {
    const configuration = yield* Atom.get(serverConfigurationState);

    if (!configuration) {
      return yield* Effect.die(new Error('Server configuration bindings are unavailable'));
    }

    return Atom.make(get => {
      const revision = get(configuration.revision);
      const enter = () => {
        if (get.registry.get(serverConfigurationState) !== configuration || get.registry.get(configuration.revision) !== revision) {
          throw new Error('The configuration-dependent read was superseded');
        }
      };

      return work(
        Effect.gen(function* readConfigurationDependentValue() {
          yield* configuration.readSnapshot;
          yield* Effect.sync(enter);
          const value = yield* read().pipe(Effect.provideService(GraphQLRequestAdmission, { enter }));
          yield* Effect.sync(enter);

          return value;
        }),
      );
    });
  });
}
