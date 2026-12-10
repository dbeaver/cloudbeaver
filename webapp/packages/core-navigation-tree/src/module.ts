/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from '@cloudbeaver/core-di';
import { ProjectsNavNodeService } from './NodesManager/ProjectsNavNodeService.js';
import { NavTreeResource } from './NodesManager/NavTreeResource.js';
import { NavNodeManagerService } from './NodesManager/NavNodeManagerService.js';
import { NavMetadataEventHandler } from './NodesManager/NavMetadataEventHandler.js';
import { NavMetadataRefreshBootstrap } from './NodesManager/NavMetadataRefreshBootstrap.js';
import { NavNodeInfoResource } from './NodesManager/NavNodeInfoResource.js';
import { DBObjectResource } from './NodesManager/DBObjectResource.js';
import { NavTreeSettingsService } from './NavTreeSettingsService.js';
import { LocaleService } from './LocaleService.js';

export default Layer.module(
  LocaleService,
  NavMetadataRefreshBootstrap,
  NavNodeManagerService,
  NavTreeSettingsService,
  NavTreeResource,
  NavNodeInfoResource,
  DBObjectResource,
  ProjectsNavNodeService,
  NavMetadataEventHandler,
);
