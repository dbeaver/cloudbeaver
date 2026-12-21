/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { type IServiceCollection, value, ModuleRegistry } from '@cloudbeaver/core-di';
import { ClientActivityService } from './ClientActivityService.js';

export function bindClientActivityService(services: IServiceCollection, source: ClientActivityService): void {
  services.addTransient(ClientActivityService, value(source));
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-client-activity',

  configure: serviceCollection => {
    if (!serviceCollection.getDescriptors(ClientActivityService).length) {
      serviceCollection.addSingleton(ClientActivityService);
    }
  },
});
