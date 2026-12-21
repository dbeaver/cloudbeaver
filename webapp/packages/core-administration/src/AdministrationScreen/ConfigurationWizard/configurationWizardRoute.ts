/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { ExecutorHandlersCollection, type IExecutor } from '@cloudbeaver/core-executor';
import type { ServerConfigResource } from '@cloudbeaver/core-root';
import { ScreenRegistry } from '@cloudbeaver/core-routing';

import type { AdministrationScreenService } from '../AdministrationScreenService.js';
import type { ConfigurationWizardService } from './ConfigurationWizardService.js';

interface IConfigurationWizardRouteAccess {
  readonly administrationScreen: Pick<AdministrationScreenService, 'isConfigurationMode' | 'navigateToRoot'>;
  readonly serverConfig: Pick<ServerConfigResource, 'load'>;
  readonly wizard: Pick<ConfigurationWizardService, 'currentStep' | 'isStepAvailable'>;
}

export class ConfigurationWizardRouteInputs extends Context.Service<
  ConfigurationWizardRouteInputs,
  IConfigurationWizardRouteAccess & { readonly isRouterActive: () => boolean }
>()('cloudbeaver/ConfigurationWizardRouteInputs') {}

export const configurationWizardRouteLayer = Layer.effectDiscard(
  Effect.gen(function* registerConfigurationWizardRoute() {
    const screens = yield* ScreenRegistry;
    const inputs = yield* ConfigurationWizardRouteInputs;

    yield* Effect.acquireRelease(
      Effect.sync(() => retainConfigurationWizardRoute(screens.routeChange, inputs, () => screens.active && inputs.isRouterActive())),
      release => Effect.sync(release),
    );
  }),
);

export function retainConfigurationWizardRoute(
  routeChange: IExecutor,
  { administrationScreen, serverConfig, wizard }: IConfigurationWizardRouteAccess,
  isActive: () => boolean,
): () => void {
  const contribution = new ExecutorHandlersCollection();
  let attached = true;
  const isCurrent = () => attached && isActive();

  async function onRouteChange(): Promise<void> {
    if (!isCurrent()) {
      return;
    }

    try {
      await serverConfig.load();
    } catch (error) {
      if (isCurrent()) {
        throw error;
      }

      return;
    }

    if (!isCurrent() || !administrationScreen.isConfigurationMode) {
      return;
    }

    const isCurrentStepAvailable = wizard.currentStep && wizard.isStepAvailable(wizard.currentStep.name);

    if (!isCurrentStepAvailable && isCurrent()) {
      administrationScreen.navigateToRoot();
    }
  }

  routeChange.addCollection(contribution.addHandler(onRouteChange));

  return () => {
    attached = false;
    contribution.removeHandler(onRouteChange);
    const index = routeChange.collections.indexOf(contribution);

    if (index !== -1) {
      routeChange.collections.splice(index, 1);
    }
  };
}
