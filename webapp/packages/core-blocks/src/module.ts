/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, proxy } from '@cloudbeaver/core-di';

import { PlatformIconService } from './PlatformIcons/PlatformIconService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-blocks',

  configure: serviceCollection => {
    serviceCollection.addSingleton(PlatformIconService).addSingleton(Bootstrap, proxy(PlatformIconService));
  },
});
