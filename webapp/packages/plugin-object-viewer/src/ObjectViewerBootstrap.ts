/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, inject } from '@cloudbeaver/core-di';

import { ObjectPropertiesPageService } from './ObjectPropertiesPage/ObjectPropertiesPageService.js';
import { ObjectPropertyTableFooterService } from './ObjectPropertiesPage/ObjectPropertyTable/ObjectPropertyTableFooterService.js';
import { ObjectViewerTabService } from './ObjectViewerTabService.js';

export class ObjectViewerBootstrap extends Bootstrap {
  private readonly objectViewerTabService = inject(ObjectViewerTabService);
  private readonly objectPropertiesPageService = inject(ObjectPropertiesPageService);
  private readonly objectPropertyTableFooterService = inject(ObjectPropertyTableFooterService);

  override register(): void {
    this.objectViewerTabService.registerTabHandler();
    this.objectPropertiesPageService.registerDBObjectPage();
    this.objectPropertyTableFooterService.registerFooterActions();
  }
}
