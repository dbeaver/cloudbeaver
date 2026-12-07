/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { ExecutorHandlersCollection } from '@cloudbeaver/core-executor';
import { ServerConfigResource } from '@cloudbeaver/core-root';
import { ScreenService } from '@cloudbeaver/core-routing';

import { AdministrationScreenService } from '../AdministrationScreenService.js';
import { ConfigurationWizardService } from './ConfigurationWizardService.js';

@injectable(() => [AdministrationScreenService, ScreenService, ServerConfigResource, ConfigurationWizardService])
export class ConfigurationWizardScreenService extends Bootstrap {
  private detachRouteListener?: () => void;

  constructor(
    private readonly administrationScreenService: AdministrationScreenService,
    private readonly screenService: ScreenService,
    private readonly serverConfigResource: ServerConfigResource,
    private readonly configurationWizardService: ConfigurationWizardService,
  ) {
    super();
  }

  override register(): void {
    if (this.detachRouteListener) {
      return;
    }

    const { routeChange, routerService } = this.screenService;
    const contribution = new ExecutorHandlersCollection();
    const isCurrent = () => this.detachRouteListener === detach && routerService.active;
    const handler = () => this.onRouteChange(isCurrent);
    const detach = () => {
      contribution.removeHandler(handler);
      const index = routeChange.collections.indexOf(contribution);

      if (index !== -1) {
        routeChange.collections.splice(index, 1);
      }
    };

    this.detachRouteListener = detach;
    routeChange.addCollection(contribution.addHandler(handler));
  }

  protected override dispose(): void {
    const detach = this.detachRouteListener;
    this.detachRouteListener = undefined;
    detach?.();
  }

  private async onRouteChange(isCurrent: () => boolean): Promise<void> {
    if (!isCurrent()) {
      return;
    }

    try {
      await this.serverConfigResource.load();
    } catch (error) {
      if (isCurrent()) {
        throw error;
      }

      return;
    }

    if (!isCurrent() || !this.administrationScreenService.isConfigurationMode) {
      return;
    }

    const isCurrentStepAvailable =
      this.configurationWizardService.currentStep &&
      this.configurationWizardService.isStepAvailable(this.configurationWizardService.currentStep.name);

    if (!isCurrentStepAvailable && isCurrent()) {
      this.administrationScreenService.navigateToRoot();
    }
  }
}
