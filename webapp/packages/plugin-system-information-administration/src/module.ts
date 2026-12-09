/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { App, Bootstrap, Dependency, factory, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { Localization } from '@cloudbeaver/core-localization';
import { SessionPermissions } from '@cloudbeaver/core-root';
import { coreRootLayer } from '@cloudbeaver/core-root/module';
import { GraphQLTransport } from '@cloudbeaver/core-sdk';
import { AdministrationProductInfo, administrationProductInfoLayer } from '@cloudbeaver/plugin-product-information-administration/module';

import { SystemInformationResource } from './SystemInformationResource.js';
import { SystemInformationBootstrap } from './SystemInformationBootstrap.js';
import { LocaleService } from './LocaleService.js';

export class SystemInformation extends Context.Service<SystemInformation, Effect.Effect<SystemInformationResource>>()(
  '@cloudbeaver/plugin-system-information-administration/SystemInformation',
) {
  static readonly layer = Layer.effect(
    SystemInformation,
    Effect.gen(function* makeSystemInformation() {
      const graphQL = yield* GraphQLTransport;
      const permissions = yield* SessionPermissions;
      const scope = yield* Effect.scope;
      return yield* Effect.cached(Effect.acquireRelease(
        Effect.sync(() => new SystemInformationResource(graphQL, permissions)),
        resource => Effect.sync(resource.releaseListeners),
      ).pipe(Scope.provide(scope)));
    }),
  );
}

class SystemInformationStartup extends Context.Service<
  SystemInformationStartup,
  { readonly locale: LocaleService; readonly tab: Effect.Effect<SystemInformationBootstrap> }
>()('@cloudbeaver/plugin-system-information-administration/SystemInformationStartup') {
  static readonly layer = Layer.effect(
    SystemInformationStartup,
    Effect.gen(function* makeSystemInformationStartup() {
      const localization = yield* Localization;
      const info = yield* AdministrationProductInfo;

      return SystemInformationStartup.of({
        locale: new LocaleService(localization),
        tab: yield* Effect.cached(Effect.map(info, service => new SystemInformationBootstrap(service))),
      });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-system-information-administration',
  effectLayer: Layer.merge(
    SystemInformation.layer.pipe(Layer.provide(coreRootLayer)),
    SystemInformationStartup.layer.pipe(Layer.provide(Layer.merge(Localization.layer, administrationProductInfoLayer))),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Dependency, proxy(SystemInformationResource))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(SystemInformationStartup).locale, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SystemInformationStartup).tab), App))
      .addSingleton(SystemInformationResource, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SystemInformation)), App));
  },
});
