/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from '@cloudbeaver/core-di';
import { ViewService } from './View/ViewService.js';
import { MenuService } from './Menu/MenuService.js';
import { KeyBindingService } from './Action/KeyBinding/KeyBindingService.js';
import { ActionService } from './Action/ActionService.js';

export default Layer.module(ActionService, ViewService, MenuService, KeyBindingService);
