/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import type { GraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { Context, Effect, Layer, type Scope } from 'effect';
import { Atom } from 'effect/reactivity';
import { UsersResource } from '../../UsersResource.js';
import { TeamsResource } from '../../TeamsResource.js';
import { TeamRoleAssignments } from '../../TeamRoleAssignments.js';
import { AdminTeamMetaParametersAccess } from '../compatibility/AdminTeamMetaParametersAccess.js';
import { AdminUserMetadataAccess } from '../compatibility/AdminUserMetadataAccess.js';
import { AdminRoles } from '../domain/AdminRoles.js';
import { AdminTeamMetaParameters } from '../domain/AdminTeamMetaParameters.js';
import { subjectInventoryLayer, subjectInventoryServices } from './subjectInventoryServices.js';

export class AuthenticationAdministration extends Context.Service<AuthenticationAdministration>()('cloudbeaver/AuthenticationAdministration', {
  make: (session: EffectSession, endpoint: string) =>
    Effect.gen(function* sessionAdministration() {
      const roles = yield* AdminRoles;
      const teamMetadata = yield* AdminTeamMetaParameters;

      return {
        users: new UsersResource(session),
        teams: new TeamsResource(session),
        assignments: new TeamRoleAssignments(session, roles),
        userMetadata: new AdminUserMetadataAccess(session, endpoint),
        teamMetadata: new AdminTeamMetaParametersAccess(session, teamMetadata),
      };
    }),
}) {}

export type AdministrationCommands = AuthenticationAdministration['Service'];
const binding = Atom.make<AdministrationCommands | null>(null).pipe(Atom.keepAlive);

export function initializeAuthenticationAdministration(
  session: EffectSession,
  domain: Scope.Scope,
  transport: GraphQLTransport['Service'],
): Effect.Effect<void> {
  const layer = Layer.effect(AuthenticationAdministration, AuthenticationAdministration.make(session, transport.gqlEndpoint)).pipe(
    Layer.provideMerge(Layer.mergeAll(AdminRoles.layer, AdminTeamMetaParameters.layer, subjectInventoryLayer)),
    Layer.provide(transport.protocolLayer),
  );

  return Effect.gen(function* bindAdministration() {
    const services = yield* Layer.buildWithScope(layer, domain);
    session.registry.set(subjectInventoryServices, services);
    session.registry.set(binding, Context.get(services, AuthenticationAdministration));
  });
}

export function authenticationAdministration(session: EffectSession | null | undefined): AdministrationCommands {
  const commands = session?.active && session.registry.get(binding);

  if (!commands) {
    throw new Error('Authentication administration requires an active product session');
  }

  return commands;
}
