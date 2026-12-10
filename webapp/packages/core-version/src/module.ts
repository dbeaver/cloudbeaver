/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from '@cloudbeaver/core-di';
import { VersionService } from './VersionService.js';
import { VersionResource } from './VersionResource.js';
import { VersionLocaleService } from './VersionLocaleService.js';

export default Layer.module(VersionLocaleService, VersionResource, VersionService);
