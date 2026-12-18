/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry } from '@cloudbeaver/core-di';
import { UserProfileTabsService } from './UserProfileTabsService.js';
import { UserProfileOptionsPanelService } from './UserProfileOptionsPanelService.js';
import { UserProfileFormInfoPartService } from './UserProfileForm/UserInfoPart/UserProfileFormInfoPartService.js';
import { UserProfileFormAuthenticationPartService } from './UserProfileForm/UserAuthenticationPart/UserProfileFormAuthenticationPartService.js';
import { UserProfileFormAuthenticationService } from './UserProfileForm/UserAuthenticationPart/UserProfileFormAuthenticationService.js';
import { UserProfileBootstrap } from './UserProfileBootstrap.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-user-profile',

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, UserProfileBootstrap)
      .addSingleton(UserProfileTabsService)
      .addSingleton(UserProfileOptionsPanelService)
      .addSingleton(UserProfileFormInfoPartService)
      .addSingleton(UserProfileFormAuthenticationPartService)
      .addSingleton(UserProfileFormAuthenticationService);
  },
});
