/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from '@cloudbeaver/core-di';
import { SqlGeneratorsBootstrap } from './SqlGenerators/SqlGeneratorsBootstrap.js';
import { SqlGeneratorsResource } from './SqlGenerators/SqlGeneratorsResource.js';
import { SqlGenerationService } from './SqlGenerators/SqlGenerationService.js';
import { ScriptPreviewService } from './ScriptPreview/ScriptPreviewService.js';
import { LocaleService } from './LocaleService.js';
import { GeneratorMenuBootstrap } from './GeneratorMenuBootstrap.js';

export default Layer.module(
  SqlGeneratorsResource,
  GeneratorMenuBootstrap,
  SqlGeneratorsBootstrap,
  LocaleService,
  SqlGenerationService,
  ScriptPreviewService,
);
