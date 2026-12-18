/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry } from '@cloudbeaver/core-di';
import { ObjectViewerTabService } from './ObjectViewerTabService.js';
import { ObjectViewerBootstrap } from './ObjectViewerBootstrap.js';
import { ObjectPropertyTableFooterService } from './ObjectPropertiesPage/ObjectPropertyTable/ObjectPropertyTableFooterService.js';
import { ObjectPropertiesPageService } from './ObjectPropertiesPage/ObjectPropertiesPageService.js';
import { VirtualFolderViewService } from './ObjectPropertiesPage/NavNodeView/VirtualFolder/VirtualFolderViewService.js';
import { NavNodeMetadataViewService } from './ObjectPropertiesPage/NavNodeView/NavNodeMetadata/NavNodeMetadataViewService.js';
import { DBObjectPageService } from './ObjectPage/DBObjectPageService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-object-viewer',

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, ObjectViewerBootstrap)
      .addSingleton(VirtualFolderViewService)
      .addSingleton(NavNodeMetadataViewService)
      .addSingleton(ObjectViewerTabService)
      .addSingleton(ObjectPropertyTableFooterService)
      .addSingleton(ObjectPropertiesPageService)
      .addSingleton(DBObjectPageService);
  },
});
