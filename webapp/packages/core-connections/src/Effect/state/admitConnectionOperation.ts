/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { readActiveUser } from '@cloudbeaver/core-authentication/Effect/state/ActiveUserQuery.js';
import { activeUserSnapshot } from '@cloudbeaver/core-authentication/Effect/state/activeUserState.js';
import { ProjectSnapshotUnavailable, projectDirectoryState } from '@cloudbeaver/core-projects';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { serverConfigurationState } from '@cloudbeaver/core-root/ServerConfiguration/state/serverConfigurationState.js';
import { Effect } from 'effect';
import { Atom } from 'effect/reactivity';

export function hasConnectionAccess(session: EffectSession): boolean {
  if (!session.active) {
    return false;
  }

  const { registry } = session;
  const configuration = registry.get(serverConfigurationState);

  return !!registry.get(activeUserSnapshot).user || (!!configuration && registry.get(configuration.display)?.configurationMode === true);
}

export function admitConnectionOperation(session: EffectSession, enter: () => void): Effect.Effect<boolean, unknown> {
  const check = Effect.try({ try: enter, catch: cause => cause });
  return session.run(
    Effect.gen(function* admitConnection() {
      yield* check;
      yield* readActiveUser(session);
      yield* check;

      if (!hasConnectionAccess(session)) {
        return false;
      }

      const projects = yield* Atom.get(projectDirectoryState);

      if (!projects) {
        return yield* new ProjectSnapshotUnavailable({ sessionIncarnation: session.incarnation, reason: 'MissingBindings' });
      }

      const clear = yield* Atom.get(projects.clearRevision);
      const inventory = yield* Effect.exit(projects.readAdmittedSnapshot);
      yield* check;

      if ((yield* Atom.get(projectDirectoryState)) !== projects || (yield* Atom.get(projects.clearRevision)) !== clear) {
        return yield* new ProjectSnapshotUnavailable({ sessionIncarnation: session.incarnation, reason: 'Cleared' });
      }

      yield* inventory.pipe(
        Effect.catchIf(
          error =>
            error instanceof ProjectSnapshotUnavailable && (error.reason === 'AuthenticationRequired' || error.reason === 'PublicAccessDisabled'),
          () => Effect.void,
        ),
      );

      yield* check;

      return hasConnectionAccess(session);
    }),
  );
}
