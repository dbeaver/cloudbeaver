/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer, Scope } from 'effect';

import { type ServerConfigResource, ServerConfiguration } from '@cloudbeaver/core-root';
import { ApplicationScreens, type ScreenService } from '@cloudbeaver/core-routing';

import { AdministrationScreen, type AdministrationScreenService } from '../AdministrationScreenService.js';
import { ConfigurationWizard, type ConfigurationWizardService } from './ConfigurationWizardService.js';

export class ConfigurationWizardScreenService {
  static readonly acquire = Effect.gen(function* acquireConfigurationWizardScreen() {
    const administration = yield* AdministrationScreen;
    const screens = yield* ApplicationScreens;
    const config = yield* ServerConfiguration;
    const wizard = yield* ConfigurationWizard;
    const scope = yield* Effect.scope;

    return yield* Effect.cached(
      Effect.acquireRelease(
        Effect.gen(function* makeConfigurationWizardScreenService() {
          const administrationScreen = yield* administration;
          const screenService = yield* screens.service;
          const wizardService = yield* wizard;

          return new ConfigurationWizardScreenService(administrationScreen, screenService, config, wizardService);
        }),
        screen => Effect.sync(() => screen.screenService.routeChange.removeHandler(screen.onScreenRouteChanged)),
      ).pipe(Scope.provide(scope)),
    );
  });

  private readonly onScreenRouteChanged = this.onRouteChange.bind(this);

  constructor(
    private readonly administrationScreenService: AdministrationScreenService,
    private readonly screenService: ScreenService,
    private readonly serverConfigResource: ServerConfigResource,
    private readonly configurationWizardService: ConfigurationWizardService,
  ) {
    this.screenService.routeChange.addHandler(this.onScreenRouteChanged);
  }

  private async onRouteChange() {
    // this is need for this.isConfigurationMode
    await this.serverConfigResource.load();

    if (!this.administrationScreenService.isConfigurationMode) {
      return;
    }

    const isCurrentStepAvailable =
      this.configurationWizardService.currentStep &&
      this.configurationWizardService.isStepAvailable(this.configurationWizardService.currentStep.name);

    if (!isCurrentStepAvailable) {
      this.administrationScreenService.navigateToRoot();
    }
  }
}

export class ConfigurationWizardScreen extends Context.Service<ConfigurationWizardScreen, Effect.Effect<ConfigurationWizardScreenService>>()(
  '@cloudbeaver/core-administration/ConfigurationWizardScreen',
) {
  static readonly layer = Layer.effect(ConfigurationWizardScreen, ConfigurationWizardScreenService.acquire);
}
