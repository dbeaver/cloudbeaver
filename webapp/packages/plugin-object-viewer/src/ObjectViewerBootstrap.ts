/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import type { IActionHandlerOptions } from '@cloudbeaver/core-view';

import { ObjectPropertiesPageService } from './ObjectPropertiesPage/ObjectPropertiesPageService.js';
import { ObjectPropertyTableFooterService } from './ObjectPropertiesPage/ObjectPropertyTable/ObjectPropertyTableFooterService.js';
import { ObjectViewerTabService } from './ObjectViewerTabService.js';

@injectable(() => [ObjectViewerTabService, ObjectPropertiesPageService, ObjectPropertyTableFooterService])
export class ObjectViewerBootstrap extends Bootstrap {
  constructor(
    private readonly objectViewerTabService: ObjectViewerTabService,
    private readonly objectPropertiesPageService: ObjectPropertiesPageService,
    private readonly objectPropertyTableFooterService: ObjectPropertyTableFooterService,
  ) {
    super();
  }

  override register(addDeleteAction?: (handler: IActionHandlerOptions) => void): void {
    this.objectViewerTabService.registerTabHandler();
    this.objectPropertiesPageService.registerDBObjectPage();
    this.objectPropertyTableFooterService.registerFooterActions(addDeleteAction);
  }
}
