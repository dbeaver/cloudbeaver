/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from '@cloudbeaver/core-di';
import { TabsBootstrap } from './Tabs/TabsBootstrap.js';
import { SideBarPanelService } from './SideBarPanel/SideBarPanelService.js';
import { LeftBarPanelService } from './SideBarPanel/LeftBarPanelService.js';
import { BottomPanelService } from './SideBarPanel/BottomPanelService.js';
import { NavigationService } from './Screens/AppScreen/NavigationService.js';
import { OptionsPanelService } from './Screens/AppScreen/OptionsPanelService.js';
import { LocaleService } from './LocaleService.js';
import { ClipboardBootstrap } from './Clipboard/ClipboardBootstrap.js';
import { ClipboardService } from './Clipboard/ClipboardService.js';

export default Layer.module(
  ClipboardBootstrap,
  LocaleService,
  TabsBootstrap,
  ClipboardService,
  SideBarPanelService,
  LeftBarPanelService,
  BottomPanelService,
  NavigationService,
  OptionsPanelService,
);
