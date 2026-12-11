/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from '@cloudbeaver/core-di';
import { HolidaysService } from './HolidaysService.js';
import { ChristmasService } from './Christmas/ChristmasService.js';

export default Layer.module(ChristmasService, HolidaysService);
