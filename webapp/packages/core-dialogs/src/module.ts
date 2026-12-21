/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { type IServiceCollection, value, ModuleRegistry } from '@cloudbeaver/core-di';
import { CommonDialogService } from './CommonDialog/CommonDialogService.js';
import { Context } from 'effect';

export class ApplicationDialogs extends Context.Service<ApplicationDialogs, CommonDialogService>()('cloudbeaver/ApplicationDialogs') {}

export function bindCommonDialogService(services: IServiceCollection, source: CommonDialogService): void {
  services.addTransient(CommonDialogService, value(source));
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-dialogs',

  configure: serviceCollection => {
    if (!serviceCollection.getDescriptors(CommonDialogService).length) {
      serviceCollection.addSingleton(CommonDialogService);
    }
  },
});
