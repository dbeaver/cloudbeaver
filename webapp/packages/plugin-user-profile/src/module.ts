/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from '@cloudbeaver/core-di';
import { UserProfileTabsService } from './UserProfileTabsService.js';
import { UserProfileOptionsPanelService } from './UserProfileOptionsPanelService.js';
import { UserProfileFormInfoPartBootstrap } from './UserProfileForm/UserInfoPart/UserProfileFormInfoPartBootstrap.js';
import { UserProfileFormAuthenticationPartBootstrap } from './UserProfileForm/UserAuthenticationPart/UserProfileFormAuthenticationPartBootstrap.js';
import { UserProfileFormAuthenticationService } from './UserProfileForm/UserAuthenticationPart/UserProfileFormAuthenticationService.js';
import { PluginBootstrap } from './PluginBootstrap.js';
import { LocaleService } from './LocaleService.js';

export default Layer.module(
  LocaleService,
  PluginBootstrap,
  UserProfileFormAuthenticationPartBootstrap,
  UserProfileFormInfoPartBootstrap,
  UserProfileTabsService,
  UserProfileOptionsPanelService,
  UserProfileFormAuthenticationService,
);
