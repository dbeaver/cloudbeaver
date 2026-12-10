/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from '@cloudbeaver/core-di';
import { ResourceManagerScriptsSettingsService } from './ResourceManagerScriptsSettingsService.js';
import { PluginBootstrap } from './PluginBootstrap.js';
import { LocaleService } from './LocaleService.js';
import { ResourceManagerScriptsService } from './ResourceManagerScriptsService.js';

export default Layer.module(
  ResourceManagerScriptsSettingsService,
  PluginBootstrap,
  LocaleService,
  ResourceManagerScriptsService,
);
