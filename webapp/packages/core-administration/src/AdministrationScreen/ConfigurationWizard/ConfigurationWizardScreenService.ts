/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { ServerConfigResource } from '@cloudbeaver/core-root';
import { ScreenService } from '@cloudbeaver/core-routing';

import { AdministrationScreenService } from '../AdministrationScreenService.js';
import { retainConfigurationWizardRoute } from './configurationWizardRoute.js';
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
    const inputs = {
      administrationScreen: this.administrationScreenService,
      serverConfig: this.serverConfigResource,
      wizard: this.configurationWizardService,
    };

    this.detachRouteListener = retainConfigurationWizardRoute(routeChange, inputs, () => routerService.active);
  }

  protected override dispose(): void {
    const detach = this.detachRouteListener;
    this.detachRouteListener = undefined;
    detach?.();
  }
}
