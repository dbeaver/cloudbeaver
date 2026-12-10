/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from '@cloudbeaver/core-di';
import { ConnectionSearchService } from './Search/ConnectionSearchService.js';
import { SearchConnectionPluginBootstrap } from './SearchConnectionPluginBootstrap.js';
import { LocaleService } from './LocaleService.js';
import { ConnectionSearchSettingsService } from './ConnectionSearchSettingsService.js';

export default Layer.module(
  ConnectionSearchSettingsService,
  ConnectionSearchService,
  SearchConnectionPluginBootstrap,
  LocaleService,
);
