/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from '@cloudbeaver/core-di';
import { PluginBootstrap } from './PluginBootstrap.js';
import { ResourceManagerSettingsService } from './ResourceManagerSettingsService.js';
import { ResourceProjectsResource } from './ResourceProjectsResource.js';
import { ResourceManagerService } from './ResourceManagerService.js';
import { LocaleService } from './LocaleService.js';

export default Layer.module(
  ResourceManagerSettingsService,
  ResourceProjectsResource,
  LocaleService,
  PluginBootstrap,
  ResourceManagerService,
);
