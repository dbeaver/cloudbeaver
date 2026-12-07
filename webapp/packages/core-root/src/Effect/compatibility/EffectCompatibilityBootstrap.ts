/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { GraphQLService } from '@cloudbeaver/core-sdk';
import { bindSessionGraphQLTransport, GraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { type Context, Effect, Layer, ManagedRuntime } from 'effect';
import type { AtomRegistry } from 'effect/reactivity';

import { ServerConfigurationApi } from '../../ServerConfiguration/api/ServerConfigurationApi.js';
import { initializeServerConfiguration } from '../../ServerConfiguration/composition/initializeServerConfiguration.js';
import { ServerConfiguration } from '../../ServerConfiguration/domain/ServerConfiguration.js';
import { ConfigurationWriteAdmission } from '../../ServerConfiguration/domain/ConfigurationWriteAdmission.js';
import { SessionExpireService } from '../../SessionExpireService.js';
import { ServerSessionApi } from '../api/ServerSessionApi.js';
import { ServerLicenseApi } from '../api/ServerLicenseApi.js';
import { initializeServerSession } from '../composition/initializeServerSession.js';
import { initializeServerLicense } from '../composition/initializeServerLicense.js';
import { ServerSession } from '../domain/ServerSession.js';
import { ServerLicense } from '../domain/ServerLicense.js';
import { ServerSettingsCatalog } from '../domain/ServerSettingsCatalog.js';
import { ServerSettingsCatalogApi } from '../api/ServerSettingsCatalogApi.js';
import { initializeServerSettingsCatalog } from '../composition/initializeServerSettingsCatalog.js';
import { EffectRuntimeService } from '../lifecycle/EffectRuntimeService.js';
import { ServerNavigatorDefaults } from '../domain/ServerNavigatorDefaults.js';
import { ServerNavigatorDefaultsApi } from '../api/ServerNavigatorDefaultsApi.js';
import { initializeNavigatorDefaults } from '../composition/initializeNavigatorDefaults.js';
import { ServerPasswordPolicy } from '../domain/ServerPasswordPolicy.js';
import { ServerPasswordPolicyApi } from '../api/ServerPasswordPolicyApi.js';
import { initializeServerPasswordPolicy } from '../state/serverPasswordPolicyState.js';
import { ServerQuotas } from '../domain/ServerQuotas.js';
import { ServerQuotasApi } from '../api/ServerQuotasApi.js';
import { initializeServerQuotas } from '../state/serverQuotasState.js';
import { ProductMetadataApi } from '../api/ProductMetadataApi.js';
import { ProductMetadata } from '../domain/ProductMetadata.js';
import { initializeProductMetadata } from '../state/productMetadataState.js';
import { ServerFeaturesApi } from '../api/ServerFeaturesApi.js';
import { ServerFeatures } from '../domain/ServerFeatures.js';
import { initializeServerFeatureCatalog } from '../state/serverFeatureCatalog.js';

export type EffectApplicationOwner = {
  readonly application: Context.Service.Shape<typeof EffectRuntimeService>;
};

@injectable(() => [GraphQLService, SessionExpireService])
export class EffectCompatibilityBootstrap extends Bootstrap {
  private runtime?: ManagedRuntime.ManagedRuntime<EffectRuntimeService, never>;
  private value?: Context.Service.Shape<typeof EffectRuntimeService>;
  private readonly expire = () => this.requestReset();

  constructor(
    private readonly graphQLService: GraphQLService,
    private readonly sessionExpireService: SessionExpireService,
    private readonly owner?: EffectApplicationOwner,
  ) {
    super();
  }

  get application() {
    if (!this.value) {
      throw new Error('Native application is not initialized');
    }

    return this.value;
  }

  get applicationIfInitialized(): EffectApplicationOwner['application'] | undefined {
    return this.value;
  }

  override async register(): Promise<void> {
    if (this.owner) {
      this.value = this.owner.application;
      this.sessionExpireService.onSessionExpire.addHandler(this.expire);

      return;
    }

    const configuration = ServerConfiguration.layer.pipe(
      Layer.provide(ServerConfigurationApi.layer),
      Layer.provide(GraphQLTransport.protocolLayer),
      Layer.provide(Layer.succeed(GraphQLTransport, this.graphQLService.transport)),
    );

    const session = ServerSession.layer.pipe(
      Layer.provide(ServerSessionApi.layer),
      Layer.provide(GraphQLTransport.protocolLayer),
      Layer.provide(Layer.succeed(GraphQLTransport, this.graphQLService.transport)),
    );

    const license = ServerLicense.layer.pipe(
      Layer.provide(ServerLicenseApi.layer),
      Layer.provide(GraphQLTransport.protocolLayer),
      Layer.provide(Layer.succeed(GraphQLTransport, this.graphQLService.transport)),
    );

    const settingsCatalog = ServerSettingsCatalog.layer.pipe(
      Layer.provide(ServerSettingsCatalogApi.layer),
      Layer.provide(this.graphQLService.transport.protocolLayer),
    );

    const navigatorDefaults = ServerNavigatorDefaults.layer.pipe(
      Layer.provide(ServerNavigatorDefaultsApi.layer),
      Layer.provide(this.graphQLService.transport.protocolLayer),
    );

    const transport = this.graphQLService.transport;
    this.runtime = ManagedRuntime.make(
      Layer.effect(
        EffectRuntimeService,
        EffectRuntimeService.make((work, domain) =>
          Effect.gen(function* initializeRootSession() {
            yield* bindSessionGraphQLTransport(transport);

            yield* initializeServerConfiguration(
              configuration.pipe(Layer.provide(Layer.succeed(ConfigurationWriteAdmission, { run: work }))),
              work,
              domain,
            );

            const metadata = yield* Layer.buildWithScope(
              Layer.mergeAll(
                ServerPasswordPolicy.layer.pipe(Layer.provide(ServerPasswordPolicyApi.layer)),
                ServerQuotas.layer.pipe(Layer.provide(ServerQuotasApi.layer)),
                ProductMetadata.layer.pipe(Layer.provide(ProductMetadataApi.layer)),
                ServerFeatures.layer.pipe(Layer.provide(ServerFeaturesApi.layer)),
              ).pipe(Layer.provide(transport.protocolLayer)),
              domain,
            );
            yield* initializeServerPasswordPolicy(yield* Effect.provideContext(ServerPasswordPolicy, metadata), work);
            yield* initializeServerQuotas(yield* Effect.provideContext(ServerQuotas, metadata), work);

            yield* initializeServerLicense(license, work, domain);

            yield* initializeNavigatorDefaults(
              navigatorDefaults.pipe(Layer.provide(Layer.succeed(ConfigurationWriteAdmission, { run: work }))),
              work,
              domain,
            );

            yield* initializeServerSession(session, work, domain);
            yield* initializeProductMetadata(yield* Effect.provideContext(ProductMetadata, metadata));
            yield* initializeServerFeatureCatalog(yield* Effect.provideContext(ServerFeatures, metadata));
            yield* initializeServerSettingsCatalog(settingsCatalog, work, domain);
          }),
        ),
      ),
    );

    try {
      this.value = await this.runtime.runPromise(EffectRuntimeService);
    } catch (error) {
      await this.runtime.dispose();
      this.runtime = undefined;
      throw error;
    }

    this.sessionExpireService.onSessionExpire.addHandler(this.expire);
  }

  resetSession(): Promise<void> {
    if (!this.value) {
      return Effect.runPromise(Effect.interrupt);
    }

    return Effect.runPromise(this.value.resetSession);
  }

  requestReset(): void {
    if (!this.value || this.value.isDisposed) {
      return;
    }

    void this.resetSession().catch(error => console.error(error));
  }

  runPromise<A, E>(effect: Effect.Effect<A, E, AtomRegistry.AtomRegistry>, signal?: AbortSignal): Promise<A> {
    if (!this.value) {
      return Effect.runPromise(Effect.interrupt);
    }

    return Effect.runPromise(this.value.run(effect), { signal });
  }

  detachExpiry(): void {
    this.sessionExpireService.onSessionExpire.removeHandler(this.expire);
  }

  protected override async dispose(): Promise<void> {
    try {
      this.detachExpiry();
    } finally {
      try {
        await this.runtime?.dispose();
      } finally {
        this.runtime = undefined;
        this.value = undefined;
      }
    }
  }
}
