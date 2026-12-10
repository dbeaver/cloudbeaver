/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from '@cloudbeaver/core-di';
import { PermissionsResource } from './PermissionsResource.js';
import { ConfigurationWizardService } from './AdministrationScreen/ConfigurationWizard/ConfigurationWizardService.js';
import { ConfigurationWizardScreenService } from './AdministrationScreen/ConfigurationWizard/ConfigurationWizardScreenService.js';
import { AdministrationScreenService } from './AdministrationScreen/AdministrationScreenService.js';
import { AdministrationLocaleService } from './AdministrationLocaleService.js';
import { AdministrationItemService } from './AdministrationItem/AdministrationItemService.js';
import { ServerConfigurationFeatureGroupsService } from './ServerConfigurationFeatureGroupsService.js';

export default Layer.module(
  AdministrationLocaleService,
  ConfigurationWizardScreenService,
  PermissionsResource,
  AdministrationItemService,
  ServerConfigurationFeatureGroupsService,
  ConfigurationWizardService,
  AdministrationScreenService,
);
