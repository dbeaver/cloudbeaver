/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { EAdminPermission } from '@cloudbeaver/core-root';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { serverSessionState } from '@cloudbeaver/core-root/Effect/state/serverSessionState.js';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { Effect } from 'effect';

import { AdminRoles } from './Effect/domain/AdminRoles.js';

export const USER_TEAM_ROLE_SUPERVISOR = 'Supervisor';

@injectable(() => [EffectCompatibilityBootstrap])
export class TeamRoleAssignments {
  constructor(private readonly runtime: EffectCompatibilityBootstrap) {}

  captureAssignment(): {
    assertCurrent(): void;
    assign(userId: string, teamId: string, teamRole: string | null): Promise<boolean | null>;
  } {
    const application = this.runtime.application;
    const session = application.current;
    const transport = session?.active ? session.registry.get(sessionGraphQLTransport) : null;
    const state = session?.active ? session.registry.get(serverSessionState) : null;

    if (!session || !transport || !state) {
      throw new Error('The team role session is unavailable');
    }

    const assertCurrent = () => {
      if (!session.active || application.current !== session || session.registry.get(sessionGraphQLTransport) !== transport) {
        throw new Error('The team role session was superseded');
      }
    };

    return {
      assertCurrent,
      async assign(userId, teamId, teamRole) {
        assertCurrent();
        const permissions = state.permissions;
        await Effect.runPromise(session.run(permissions.readSnapshot));
        assertCurrent();

        const revision = session.registry.get(permissions.revision);
        const enter = () => {
          assertCurrent();
          const snapshot = session.registry.get(permissions.snapshot);

          if (
            session.registry.get(permissions.revision) !== revision ||
            snapshot.outdated ||
            snapshot.synchronizationRequired ||
            !snapshot.grants.includes(EAdminPermission.admin)
          ) {
            throw new Error('The team role assignment is no longer admitted');
          }
        };

        return Effect.runPromise(
          Effect.flatMap(AdminRoles, roles => roles.assignTeamRole({ userId, teamId, teamRole: teamRole ?? undefined })).pipe(
            Effect.provide(AdminRoles.layer),
            Effect.provide(transport.protocolLayer),
            Effect.provideService(GraphQLRequestAdmission, { enter }),
          ),
        );
      },
    };
  }
}
