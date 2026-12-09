/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer, Scope } from 'effect';

import {
  CachedMapAllKey,
  CachedMapResource,
  isResourceAlias,
  type ResourceKey,
  resourceKeyList,
  type ResourceKeySimple,
  ResourceKeyUtils,
} from '@cloudbeaver/core-resource';
import { type GraphQLService, GraphQLTransport } from '@cloudbeaver/core-sdk';

import type { TeamMetaParameter } from './TeamMetaParametersResource.js';
import { TeamsCatalog, type TeamsResource } from './TeamsResource.js';

export class TeamInfoMetaParametersResource extends CachedMapResource<string, TeamMetaParameter> {
  static readonly acquire = Effect.gen(function* acquireTeamInfoMetaParameters() {
    const graphQL = yield* GraphQLTransport;
    const teams = yield* TeamsCatalog;
    const scope = yield* Effect.scope;

    return yield* Effect.cached(
      Effect.flatMap(teams.resource, resource =>
        Effect.acquireRelease(
          Effect.sync(() => new TeamInfoMetaParametersResource(graphQL, resource)),
          parameters => Effect.sync(parameters.releaseListeners),
        ),
      ).pipe(Scope.provide(scope)),
    );
  });

  private readonly onTeamDeleted = (key: ResourceKeySimple<string>) => this.delete(key);
  private readonly releaseListeners: () => void;

  constructor(
    private readonly graphQLService: GraphQLService,
    private readonly teamsResource: TeamsResource,
  ) {
    super();

    const stopSync = this.sync(this.teamsResource);
    this.teamsResource.onItemDelete.addHandler(this.onTeamDeleted);
    this.releaseListeners = () => {
      this.teamsResource.onItemDelete.removeHandler(this.onTeamDeleted);
      stopSync();
    };
  }

  protected async loader(param: ResourceKey<string>): Promise<Map<string, TeamMetaParameter>> {
    const all = this.aliases.isAlias(param, CachedMapAllKey);
    const teamsList: [string, TeamMetaParameter][] = [];

    await ResourceKeyUtils.forEachAsync(param, async key => {
      let teamId: string | undefined;

      if (!isResourceAlias(key)) {
        teamId = key;
      }

      const { teams } = await this.graphQLService.sdk.getTeamsListMetaParameters({
        teamId,
      });

      if (!teams.length) {
        throw new Error(`Team ${teamId} not found`);
      }

      const metaParameters = teams[0]?.metaParameters;

      if (teamId) {
        teamsList.push([teamId, metaParameters]);
      }
    });

    const key = resourceKeyList(teamsList.map(([teamId]) => teamId));
    const value = teamsList.map(([_, metaParameters]) => metaParameters);

    if (all) {
      this.replace(key, value);
    } else {
      this.set(key, value);
    }

    return this.data;
  }

  async setMetaParameters(teamId: string, parameters: Record<string, any>): Promise<void> {
    await this.performUpdate(teamId, [], async () => {
      await this.graphQLService.sdk.saveTeamMetaParameters({ teamId, parameters });

      if (this.data) {
        this.data.set(teamId, parameters as TeamMetaParameter);
      }
    });
  }

  protected validateKey(key: string): boolean {
    return typeof key === 'string';
  }
}

export class TeamInfoMetaParameters extends Context.Service<
  TeamInfoMetaParameters,
  { readonly resource: Effect.Effect<TeamInfoMetaParametersResource> }
>()('@cloudbeaver/core-authentication/TeamInfoMetaParameters') {
  static readonly layer = Layer.effect(
    TeamInfoMetaParameters,
    Effect.map(TeamInfoMetaParametersResource.acquire, resource => TeamInfoMetaParameters.of({ resource })),
  );
}
