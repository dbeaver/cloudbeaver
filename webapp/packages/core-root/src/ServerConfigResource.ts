/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { CachedDataResource } from '@cloudbeaver/core-resource';
import { type GraphQLService, GraphQLTransport, type ServerConfigFragment, type ServerConfigInput } from '@cloudbeaver/core-sdk';

import { DataSynchronizationQueue } from './DataSynchronization/DataSynchronizationQueue.js';
import { DataSynchronization, type DataSynchronizationService } from './DataSynchronization/DataSynchronizationService.js';
import type { ISynchronizationMessage } from './DataSynchronization/ISynchronizationMessage.js';
import { type ServerConfigEventHandler, ServerConfigurationEvents } from './ServerConfigEventHandler.js';

export const FEATURE_GIT_ID = 'git';
export const FEATURE_AI_ID = 'ai';

export type ServerConfig = ServerConfigFragment;

const CONFIGURATION_SYNC_LABEL = 'server-config';
const CONFIGURATION_SYNC_MESSAGE = 'Server Configuration';

export class ServerConfigResource extends CachedDataResource<ServerConfig | null> {
  constructor(
    private readonly graphQLService: GraphQLService,
    dataSynchronizationService?: DataSynchronizationService,
    serverConfigEventHandler?: ServerConfigEventHandler,
  ) {
    super(() => null, undefined, []);

    if (dataSynchronizationService && serverConfigEventHandler) {
      // Compatibility for direct construction; the application uses the scoped layer below.
      const { onChange } = makeConfigurationChangeHandler(this, () =>
        dataSynchronizationService.requestSynchronization(CONFIGURATION_SYNC_LABEL, CONFIGURATION_SYNC_MESSAGE),
      );

      serverConfigEventHandler.on(onChange, () => undefined, undefined, this);
    }
  }

  get redirectOnFederatedAuth(): boolean {
    return this.data?.redirectOnFederatedAuth ?? false;
  }

  get serverVersion(): string {
    return this.data?.version || '';
  }

  get workspaceId(): string {
    return this.data?.workspaceId || '';
  }

  get distributed(): boolean {
    return this.data?.distributed || false;
  }

  get configurationMode(): boolean {
    return !!this.data?.configurationMode;
  }

  get adminCredentialsSaveEnabled(): boolean {
    return this.data?.adminCredentialsSaveEnabled ?? false;
  }

  get publicCredentialsSaveEnabled(): boolean {
    return this.data?.publicCredentialsSaveEnabled ?? false;
  }

  get dbUserPasswordChangeEnabled(): boolean {
    return this.data?.dbUserPasswordChangeEnabled ?? false;
  }

  get anonymousAccessEnabled(): boolean {
    return this.data?.anonymousAccessEnabled ?? false;
  }

  get enabledFeatures(): string[] {
    return this.data?.enabledFeatures || [];
  }

  get enabledAuthProviders(): string[] {
    return this.data?.enabledAuthProviders || [];
  }

  get disabledDrivers(): string[] {
    return this.data?.disabledDrivers || [];
  }

  get credentialsSaveEnabled(): boolean {
    return this.data?.adminCredentialsSaveEnabled ?? false;
  }

  get userCredentialsSaveEnabled(): boolean {
    return this.data?.publicCredentialsSaveEnabled ?? false;
  }

  get resourceManagerEnabled() {
    return this.data?.resourceManagerEnabled ?? false;
  }

  get secretManagerEnabled() {
    return this.data?.secretManagerEnabled ?? false;
  }

  isBetaFeatureDisabled(feature: string): boolean {
    return this.data?.disabledBetaFeatures?.includes(feature) || false;
  }

  isFeatureEnabled(feature: string, serverSide = false): boolean {
    if (serverSide) {
      return this.data?.enabledFeatures.includes(feature) || false;
    }

    return this.enabledFeatures.includes(feature);
  }

  async updateProductConfiguration(configuration: any) {
    await this.performUpdate(undefined, undefined, async () => {
      await this.graphQLService.sdk.updateProductConfiguration({ configuration });
      this.setData(await this.loader());
      this.onDataOutdated.execute();
    });
  }

  async save(configuration: ServerConfigInput): Promise<void> {
    await this.performUpdate(undefined, undefined, async () => {
      await this.graphQLService.sdk.configureServer({
        configuration,
      });

      this.setData(await this.loader());
      this.onDataOutdated.execute();
    });
  }

  protected async loader(): Promise<ServerConfig> {
    const { serverConfig } = await this.graphQLService.sdk.serverConfig();
    return serverConfig;
  }
}

export class ServerConfiguration extends Context.Service<ServerConfiguration, ServerConfigResource>()('@cloudbeaver/core-root/ServerConfiguration') {
  static readonly layer = Layer.effect(
    ServerConfiguration,
    Effect.map(GraphQLTransport, transport => new ServerConfigResource(transport)),
  );
}

export const serverConfigurationSynchronizationLayer = Layer.effectDiscard(
  Effect.gen(function* synchronizeServerConfiguration() {
    const config = yield* ServerConfiguration;
    const events = yield* ServerConfigurationEvents;
    const synchronization = yield* DataSynchronization;
    const request = synchronization.request(CONFIGURATION_SYNC_LABEL, CONFIGURATION_SYNC_MESSAGE);
    const { onChange, stop } = makeConfigurationChangeHandler(config, () => Effect.runSync(request));

    yield* events.subscribe(config, onChange);
    yield* Effect.addFinalizer(() => Effect.sync(stop));
  }),
);

function makeConfigurationChangeHandler(config: ServerConfigResource, request: () => ISynchronizationMessage) {
  let active = true;
  const queue = new DataSynchronizationQueue(accepted => {
    if (active && accepted) {
      config.markOutdated();
    }
  });

  return {
    onChange: () => queue.add(request()),
    stop: () => {
      active = false;
    },
  };
}
