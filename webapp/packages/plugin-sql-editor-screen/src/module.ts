/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from '@cloudbeaver/core-di';
import { PluginBootstrap } from './PluginBootstrap.js';
import { SqlEditorScreenSettingsService } from './SqlEditorScreenSettingsService.js';
import { SqlEditorScreenBootstrap } from './Screen/SqlEditorScreenBootstrap.js';
import { SqlEditorScreenService } from './Screen/SqlEditorScreenService.js';
import { LocaleService } from './LocaleService.js';

export default Layer.module(
  SqlEditorScreenSettingsService,
  LocaleService,
  PluginBootstrap,
  SqlEditorScreenBootstrap,
  SqlEditorScreenService,
);
