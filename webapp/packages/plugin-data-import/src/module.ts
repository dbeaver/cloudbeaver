/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from '@cloudbeaver/core-di';
import { LocaleService } from './LocaleService.js';
import { DataImportService } from './DataImportService.js';
import { DataImportProcessorsResource } from './DataImportProcessorsResource.js';
import { DataImportDriverConfigurationResource } from './DataImportDriverConfigurationResource.js';
import { DataImportSettingsService } from './DataImportSettingsService.js';
import { DataImportBootstrap } from './DataImportBootstrap.js';

// force registration after export plugin
import '@cloudbeaver/plugin-data-export';
export default Layer.module(
  DataImportProcessorsResource,
  DataImportBootstrap,
  LocaleService,
  DataImportService,
  DataImportDriverConfigurationResource,
  DataImportSettingsService,
);
