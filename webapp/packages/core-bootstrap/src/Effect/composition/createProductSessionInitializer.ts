/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { authenticationLayer, initializeSessionAuthentication } from '@cloudbeaver/core-authentication/Effect/composition/sessionAuthentication.js';
import { initializeAuthenticationAdministration } from '@cloudbeaver/core-authentication/Effect/composition/AuthenticationAdministration.js';
import {
  ConnectionApi,
  ConnectionDirectory,
  ConnectionGrants,
  initializeConnectionGrants,
  ConnectionNavigatorView,
  initializeConnectionNavigatorView,
  ConnectionIncarnations,
  DriverCatalog,
  DriverCatalogApi,
  initializeConnectionDirectory,
  initializeDriverCatalog,
  initializeDriverCatalogUpload,
  projectConnectionIncarnationsLayer,
} from '@cloudbeaver/core-connections';
import { initializeNavigation, NavigationReadDenied, type NavigationStateOptions } from '@cloudbeaver/core-navigation-tree';
import { initializeProjectDirectory, ProjectApi, ProjectDirectory, ProjectIncarnations } from '@cloudbeaver/core-projects';
import { initializeResourceManager } from '@cloudbeaver/core-resource-manager';
import {
  initializeServerLicense,
  initializeNavigatorDefaults,
  initializeServerSession,
  initializeServerSettingsCatalog,
  ProductMetadata,
  ProductMetadataApi,
  ServerFeatures,
  ServerFeaturesApi,
  ServerLicense,
  ServerLicenseApi,
  ServerNavigatorDefaults,
  ServerNavigatorDefaultsApi,
  ServerPasswordPolicy,
  ServerPasswordPolicyApi,
  ServerQuotas,
  ServerQuotasApi,
  ServerSession,
  ServerSessionApi,
  ServerSettingsCatalog,
  ServerSettingsCatalogApi,
} from '@cloudbeaver/core-root';
import type { EffectSessionInitializer } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { initializeProductMetadata } from '@cloudbeaver/core-root/Effect/state/productMetadataState.js';
import { initializeServerFeatureCatalog } from '@cloudbeaver/core-root/Effect/state/serverFeatureCatalog.js';
import { initializeServerPasswordPolicy } from '@cloudbeaver/core-root/Effect/state/serverPasswordPolicyState.js';
import { initializeServerQuotas } from '@cloudbeaver/core-root/Effect/state/serverQuotasState.js';
import { ServerConfigurationApi } from '@cloudbeaver/core-root/ServerConfiguration/api/ServerConfigurationApi.js';
import { initializeServerConfiguration } from '@cloudbeaver/core-root/ServerConfiguration/composition/initializeServerConfiguration.js';
import { ServerConfiguration } from '@cloudbeaver/core-root/ServerConfiguration/domain/ServerConfiguration.js';
import { ConfigurationWriteAdmission } from '@cloudbeaver/core-root/ServerConfiguration/domain/ConfigurationWriteAdmission.js';
import { DriverLibraryUpload, GraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { Cause, type Context, Deferred, Effect, Exit, Layer } from 'effect';
import { Atom } from 'effect/reactivity';

import { prepareProjectConnectionIdentity } from '../identity/activateProjectConnectionIdentity.js';
import { admitNavigationChildren } from '../compatibility/admitNavigationChildren.js';
import { createNavigationIdentity } from '../identity/createNavigationIdentity.js';
import { identityNavigationInvalidations } from '../identity/identityNavigationInvalidations.js';
import { identityActivationBindings } from './identityActivationBindings.js';

export function createProductSessionInitializer(
  transport: Context.Service.Shape<typeof GraphQLTransport>,
  configurationApi = ServerConfigurationApi.layer,
  composeIdentity: (identity: ReturnType<typeof createNavigationIdentity>) => ReturnType<typeof createNavigationIdentity> = identity => identity,
): EffectSessionInitializer<unknown> {
  const protocol = transport.protocolLayer;
  const capabilities = Layer.mergeAll(
    ServerConfiguration.layer.pipe(Layer.provide(configurationApi)),
    ServerSession.layer.pipe(Layer.provide(ServerSessionApi.layer)),
    ProductMetadata.layer.pipe(Layer.provide(ProductMetadataApi.layer)),
    ServerFeatures.layer.pipe(Layer.provide(ServerFeaturesApi.layer)),
    ServerLicense.layer.pipe(Layer.provide(ServerLicenseApi.layer)),
    ServerNavigatorDefaults.layer.pipe(Layer.provide(ServerNavigatorDefaultsApi.layer)),
    ServerPasswordPolicy.layer.pipe(Layer.provide(ServerPasswordPolicyApi.layer)),
    ServerQuotas.layer.pipe(Layer.provide(ServerQuotasApi.layer)),
    ServerSettingsCatalog.layer.pipe(Layer.provide(ServerSettingsCatalogApi.layer)),
    authenticationLayer,
    ProjectDirectory.layer.pipe(Layer.provide(ProjectApi.layer)),
    ConnectionDirectory.layer.pipe(Layer.provide(ConnectionApi.layer)),
    ConnectionGrants.layer,
    ConnectionNavigatorView.layer,
    DriverCatalog.layer.pipe(Layer.provide(DriverCatalogApi.layer)),
    DriverLibraryUpload.layer.pipe(Layer.provide(Layer.succeed(GraphQLTransport, transport))),
  ).pipe(Layer.provide(protocol));

  return (work, domain, sessionIncarnation, session) =>
    Effect.gen(function* initializeProductSession() {
      const services = yield* Layer.buildWithScope(
        Layer.mergeAll(capabilities, projectConnectionIncarnationsLayer(sessionIncarnation)).pipe(
          Layer.provide(Layer.succeed(ConfigurationWriteAdmission, { run: work })),
        ),
        domain,
      );

      const configuration = yield* Effect.provideContext(ServerConfiguration, services);
      const serverSession = yield* Effect.provideContext(ServerSession, services);
      const license = yield* Effect.provideContext(ServerLicense, services);
      const projects = yield* Effect.provideContext(ProjectIncarnations, services);
      const connections = yield* Effect.provideContext(ConnectionIncarnations, services);
      const projectDirectory = yield* Effect.provideContext(ProjectDirectory, services);
      const connectionDirectory = yield* Effect.provideContext(ConnectionDirectory, services);
      const driverCatalog = yield* Effect.provideContext(DriverCatalog, services);
      const driverUpload = yield* Effect.provideContext(DriverLibraryUpload, services);
      const settingsCatalog = yield* Effect.provideContext(ServerSettingsCatalog, services);
      const navigatorDefaults = yield* Effect.provideContext(ServerNavigatorDefaults, services);
      const passwordPolicy = yield* Effect.provideContext(ServerPasswordPolicy, services);
      const quotas = yield* Effect.provideContext(ServerQuotas, services);
      const identity = composeIdentity(createNavigationIdentity(projects, connections));

      yield* initializeServerConfiguration(Layer.succeed(ServerConfiguration, configuration), work, domain);
      yield* initializeServerPasswordPolicy(passwordPolicy, work);
      yield* initializeServerQuotas(quotas, work);
      yield* initializeNavigatorDefaults(Layer.succeed(ServerNavigatorDefaults, navigatorDefaults), work, domain);
      yield* initializeServerLicense(Layer.succeed(ServerLicense, license), work, domain);
      yield* initializeServerSession(Layer.succeed(ServerSession, serverSession), work, domain);
      yield* initializeSessionAuthentication(services);
      yield* initializeConnectionDirectory(connectionDirectory);
      yield* initializeConnectionGrants(yield* Effect.provideContext(ConnectionGrants, services));
      yield* initializeConnectionNavigatorView(yield* Effect.provideContext(ConnectionNavigatorView, services));
      yield* initializeAuthenticationAdministration(session, domain, transport);
      yield* initializeProductMetadata(yield* Effect.provideContext(ProductMetadata, services));
      yield* initializeServerFeatureCatalog(yield* Effect.provideContext(ServerFeatures, services));
      yield* initializeServerSettingsCatalog(Layer.succeed(ServerSettingsCatalog, settingsCatalog), work, domain);
      yield* initializeDriverCatalog(Layer.succeed(DriverCatalog, driverCatalog), work, domain, sessionIncarnation);
      yield* initializeDriverCatalogUpload(Layer.succeed(DriverLibraryUpload, driverUpload), work, domain, sessionIncarnation);
      const projectState = yield* initializeProjectDirectory(Layer.succeed(ProjectDirectory, projectDirectory), work, domain, sessionIncarnation);
      const admission = yield* Deferred.make<NavigationStateOptions['admitChildren']>();
      const navigation = yield* initializeNavigation(protocol, work, domain, {
        ...identity,
        sessionIncarnation,
        admitChildren: node => Effect.flatMap(Deferred.await(admission), admit => admit(node)),
      });

      yield* initializeResourceManager(transport, domain, navigation);

      yield* Atom.set(identityActivationBindings, {
        prepare: (sources, isCurrent, onFailure, onReconciled) =>
          prepareProjectConnectionIdentity({
            sessionIncarnation,
            projects,
            connections,
            projectState,
            connectionDirectory,
            sources,
            work,
            isCurrent,
            onFailure,
            onReconciled,
            onReady: Deferred.succeed(admission, node => admitNavigationChildren(sources, isCurrent, node)).pipe(Effect.asVoid),
            onImpact: impact => {
              try {
                const result = Effect.runSyncExit(
                  navigation.state.invalidateMany(identityNavigationInvalidations(impact, projects, identity.session)),
                );

                if (Exit.isFailure(result)) {
                  onFailure(result.cause);
                  return false;
                }

                return true;
              } catch (error) {
                onFailure(Cause.die(error));
                return false;
              }
            },
          }).pipe(
            Effect.map(prepared => ({
              start: prepared.start.pipe(
                Effect.onError(cause =>
                  Deferred.succeed(admission, node =>
                    Effect.fail(new NavigationReadDenied({ nodePath: node.uri, reason: 'PrerequisiteFailed', cause })),
                  ),
                ),
              ),
            })),
            Effect.onError(cause =>
              Deferred.succeed(admission, node => Effect.fail(new NavigationReadDenied({ nodePath: node.uri, reason: 'PrerequisiteFailed', cause }))),
            ),
          ),
      });

      yield* Effect.addFinalizer(() => Atom.set(identityActivationBindings, null));
    });
}
