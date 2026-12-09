/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer, Scope } from 'effect';

import { CachedDataResource } from '@cloudbeaver/core-resource';
import { type SessionResource, SessionStateResource } from '@cloudbeaver/core-root';
import { type GraphQLService, GraphQLTransport, type IObjectPropertyInfo } from '@cloudbeaver/core-sdk';

export type TeamMetaParameter = IObjectPropertyInfo;

export class TeamMetaParametersResource extends CachedDataResource<TeamMetaParameter[]> {
  readonly releaseListeners: () => void;
  constructor(
    private readonly graphQLService: GraphQLService,
    sessionResource: SessionResource,
  ) {
    super(() => []);

    this.releaseListeners = this.sync(
      sessionResource,
      () => {},
      () => {},
    );
  }

  protected async loader(): Promise<TeamMetaParameter[]> {
    const { parameters } = await this.graphQLService.sdk.getTeamMetaParameters();
    return parameters;
  }
}

export class TeamMetaParametersData extends Context.Service<TeamMetaParametersData, { readonly resource: Effect.Effect<TeamMetaParametersResource> }>()(
  '@cloudbeaver/core-authentication/TeamMetaParametersData',
) {
  static readonly layer = Layer.effect(
    TeamMetaParametersData,
    Effect.gen(function* makeTeamMetaParametersData() {
      const graphQL = yield* GraphQLTransport;
      const session = yield* SessionStateResource;
      const scope = yield* Effect.scope;
      const resource = yield* Effect.cached(Effect.acquireRelease(
        Effect.sync(() => new TeamMetaParametersResource(graphQL, session)),
        resource => Effect.sync(resource.releaseListeners),
      ).pipe(Scope.provide(scope)));

      return TeamMetaParametersData.of({ resource });
    }),
  );
}
