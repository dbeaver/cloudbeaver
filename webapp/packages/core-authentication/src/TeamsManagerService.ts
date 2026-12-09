/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { TeamsCatalog, type TeamsResource } from './TeamsResource.js';

export class TeamsManagerService {
  constructor(readonly teamsResource: TeamsResource) {}
}

export class TeamsManagement extends Context.Service<TeamsManagement, { readonly service: Effect.Effect<TeamsManagerService> }>()(
  '@cloudbeaver/core-authentication/TeamsManagement',
) {
  static readonly layer = Layer.effect(
    TeamsManagement,
    Effect.gen(function* makeTeamsManagement() {
      const teams = yield* TeamsCatalog;
      const service = yield* Effect.cached(Effect.map(teams.resource, resource => new TeamsManagerService(resource)));

      return TeamsManagement.of({ service });
    }),
  );
}
