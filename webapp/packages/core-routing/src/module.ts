/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from '@cloudbeaver/core-di';
import { WindowsService } from './WindowsService.js';
import { ScreenService } from './Screen/ScreenService.js';
import { RouterService } from './RouterService.js';

export default Layer.module(RouterService, WindowsService, ScreenService);
