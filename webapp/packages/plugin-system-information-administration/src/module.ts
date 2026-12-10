/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from '@cloudbeaver/core-di';
import { SystemInformationResource } from './SystemInformationResource.js';
import { SystemInformationBootstrap } from './SystemInformationBootstrap.js';
import { LocaleService } from './LocaleService.js';

export default Layer.module(SystemInformationResource, LocaleService, SystemInformationBootstrap);
