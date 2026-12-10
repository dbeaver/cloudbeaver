/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from '@cloudbeaver/core-di';
import { ResourceFoldersBootstrap } from './NavNodes/ResourceFoldersBootstrap.js';
import { NavTreeRMContextMenuBootstrap } from './NavTreeRMContextMenuBootstrap.js';
import { NavResourceNodeService } from './NavResourceNodeService.js';
import { LocaleService } from './LocaleService.js';

export default Layer.module(
  LocaleService,
  ResourceFoldersBootstrap,
  NavTreeRMContextMenuBootstrap,
  NavResourceNodeService,
);
