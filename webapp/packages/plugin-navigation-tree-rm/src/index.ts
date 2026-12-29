/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import './module.js';
import { importLazyComponent } from '@cloudbeaver/core-blocks';

export * from './ResourceManagerPanel/ResourceManagerPanelService.js';
export * from './ResourceManagerPanel/IResourceManagerPanelType.js';

export * from './NavNodes/getResourceKeyFromNodeId.js';
export * from './NavNodes/getResourceNodeId.js';
export * from './NavNodes/getRmProjectNodeId.js';

export * from './Tree/DATA_CONTEXT_RESOURCE_MANAGER_TREE_RESOURCE_TYPE_ID.js';

export const ResourceManagerTree: typeof import('./Tree/ResourceManagerTree.js').ResourceManagerTree = importLazyComponent(() =>
  import('./Tree/ResourceManagerTree.js').then(m => m.ResourceManagerTree),
);

export * from './NavResourceNodeService.js';
