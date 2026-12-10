/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from '@cloudbeaver/core-di';
import { LocaleService } from './LocaleService.js';
import { AISettingsService } from './AISettingsService.js';
import { AdministrationAISettingsFormService } from './AISettingsForm/AdministrationAISettingsFormService.js';
import { AIAdministrationBootstrap } from './AIAdministrationBootstrap.js';
import { AIAdministrationTabsService } from './AIAdministrationTabsService.js';
import { AIAdministrationNavigationService } from './AIAdministrationNavigationService.js';

export default Layer.module(
  AIAdministrationBootstrap,
  LocaleService,
  AIAdministrationTabsService,
  AISettingsService,
  AdministrationAISettingsFormService,
  AIAdministrationNavigationService,
);
