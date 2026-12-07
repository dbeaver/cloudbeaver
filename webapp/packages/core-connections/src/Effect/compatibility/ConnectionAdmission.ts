/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { AppAuthService, UserInfoResource } from '@cloudbeaver/core-authentication';
import { injectable } from '@cloudbeaver/core-di';
import { ProjectSnapshotUnavailable, projectDirectoryState } from '@cloudbeaver/core-projects';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { Effect } from 'effect';
import { Atom } from 'effect/reactivity';

@injectable(() => [UserInfoResource, AppAuthService])
export class ConnectionAdmission {
  constructor(
    private readonly userInfoResource: UserInfoResource,
    private readonly appAuthService: AppAuthService,
  ) {}

  admit(session: EffectSession, enter: () => void): Promise<boolean> {
    const check = Effect.try({ try: enter, catch: cause => cause });
    const user = this.userInfoResource;
    const auth = this.appAuthService;
    const operation = Effect.gen(function* admitConnectionOperation() {
      yield* check;
      yield* Effect.tryPromise({ try: () => user.load(), catch: cause => cause });
      yield* check;

      if (!auth.authenticated) {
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

      return auth.authenticated;
    });

    return Effect.runPromise(session.run(operation));
  }
}
