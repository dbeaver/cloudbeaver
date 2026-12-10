/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer, type AnyLayer } from '@cloudbeaver/core-di';
import { LocaleService } from './LocaleService.js';
import { DVConditionalFormattingPluginBootstrap } from './DVConditionalFormattingPluginBootstrap.js';
import { GridConditionalFormattingAction } from './GridConditionalFormattingAction.js';

const moduleLayer: AnyLayer = Layer.wire(
  Layer.classes(LocaleService, DVConditionalFormattingPluginBootstrap),
  Layer.scopedService(GridConditionalFormattingAction),
);

export default moduleLayer;
