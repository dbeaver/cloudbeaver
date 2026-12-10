/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from '@cloudbeaver/core-di';
import { LocaleService } from './LocaleService.js';
import { DVResultTraceDetailsService } from './DVResultTraceDetailsService.js';
import { DVResultTraceDetailsBootstrap } from './DVResultTraceDetailsBootstrap.js';

export default Layer.module(DVResultTraceDetailsBootstrap, LocaleService, DVResultTraceDetailsService);
