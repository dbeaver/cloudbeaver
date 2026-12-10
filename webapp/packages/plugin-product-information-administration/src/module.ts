/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from '@cloudbeaver/core-di';
import { ProductInfoService } from './ProductInfoService.js';
import { LocaleService } from './LocaleService.js';
import { ProductInfoNavigationService } from './ProductInfoNavigationService.js';

export default Layer.module(ProductInfoService, ProductInfoNavigationService, LocaleService);
