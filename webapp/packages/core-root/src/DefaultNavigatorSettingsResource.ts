/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { CachedDataResource } from '@cloudbeaver/core-resource';
import { type DefaultNavigatorSettingsFragment, type GraphQLService, GraphQLTransport, type NavigatorSettingsInput } from '@cloudbeaver/core-sdk';

import { type ServerConfigResource, ServerConfiguration } from './ServerConfigResource.js';

export type DefaultNavigatorSettings = DefaultNavigatorSettingsFragment['defaultNavigatorSettings'];

export class DefaultNavigatorSettingsResource extends CachedDataResource<DefaultNavigatorSettings | null> {
  readonly releaseListeners: () => void;

  constructor(
    private readonly graphQLService: GraphQLService,
    serverConfigResource: ServerConfigResource,
  ) {
    super(() => null, undefined, []);
    this.releaseListeners = this.sync(serverConfigResource);
  }

  async save(settings: NavigatorSettingsInput): Promise<void> {
    await this.performUpdate(undefined, undefined, async () => {
      await this.graphQLService.sdk.setDefaultNavigatorSettings({ settings });
      this.setData(await this.loader());
      this.onDataOutdated.execute();
    });
  }

  protected async loader(): Promise<DefaultNavigatorSettings> {
    const { defaultNavigatorSettings } = await this.graphQLService.sdk.getDefaultNavigatorSettings();
    return defaultNavigatorSettings.defaultNavigatorSettings;
  }
}

export class NavigatorDefaults extends Context.Service<NavigatorDefaults, DefaultNavigatorSettingsResource>()('@cloudbeaver/core-root/NavigatorDefaults') {
  static readonly layer = Layer.effect(
    NavigatorDefaults,
    Effect.gen(function* makeNavigatorDefaults() {
      const graphQL = yield* GraphQLTransport;
      const config = yield* ServerConfiguration;

      return yield* Effect.acquireRelease(
        Effect.sync(() => new DefaultNavigatorSettingsResource(graphQL, config)),
        resource => Effect.sync(resource.releaseListeners),
      );
    }),
  );
}
