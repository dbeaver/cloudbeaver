/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { GraphQLRequestAdmission } from '@cloudbeaver/core-sdk/effect';
import { Effect } from 'effect';

import { NavigationStateError } from './errors/NavigationStateError.js';
import { navigationBindings, type NavigationBindings } from './navigationBindings.js';
import { trackNavigationWrite } from './navigationWriteActivity.js';

export interface INavigationCommandExecution {
  readonly navigation: NavigationBindings;
  readonly checkCurrent: Effect.Effect<void, NavigationStateError>;
}

export function runNavigationCommand<A, E>(
  session: EffectSession | undefined,
  nodePath: string,
  admit: Effect.Effect<boolean, unknown>,
  authenticated: () => boolean,
  command: (context: INavigationCommandExecution) => Effect.Effect<A, E, GraphQLRequestAdmission>,
): Promise<A | undefined> {
  const navigation = session?.active ? session.registry.get(navigationBindings) : null;

  if (!session || !navigation) {
    return Promise.reject(new NavigationStateError({ reason: 'Superseded', nodePath }));
  }

  const assertCurrent = () => {
    if (!session.active || !authenticated()) {
      throw new NavigationStateError({ reason: 'Superseded', nodePath });
    }
  };

  const checkCurrent = Effect.try({ try: assertCurrent, catch: () => new NavigationStateError({ reason: 'Superseded', nodePath }) });

  return Effect.runPromise(
    session.run(
      Effect.flatMap(admit, admitted =>
        admitted
          ? trackNavigationWrite(
              Effect.andThen(
                checkCurrent,
                Effect.suspend(() => command({ navigation, checkCurrent })),
              ),
            )
          : Effect.succeed(undefined),
      ).pipe(Effect.provideService(GraphQLRequestAdmission, { enter: assertCurrent })),
    ),
  );
}
