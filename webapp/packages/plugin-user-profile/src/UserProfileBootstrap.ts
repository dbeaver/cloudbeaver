/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { TopNavService } from '@cloudbeaver/plugin-top-app-bar';
import { UserProfileFormAuthenticationPartService } from './UserProfileForm/UserAuthenticationPart/UserProfileFormAuthenticationPartService.js';
import { UserProfileFormInfoPartService } from './UserProfileForm/UserInfoPart/UserProfileFormInfoPartService.js';

const UserMenu = importLazyComponent(() => import('./UserMenu/UserMenu.js').then(m => m.UserMenu));

@injectable(() => [UserProfileFormAuthenticationPartService, UserProfileFormInfoPartService, TopNavService])
export class UserProfileBootstrap extends Bootstrap {
  constructor(
    private readonly userProfileFormAuthenticationPartService: UserProfileFormAuthenticationPartService,
    private readonly userProfileFormInfoPartService: UserProfileFormInfoPartService,
    private readonly topNavService: TopNavService,
  ) {
    super();
  }

  override register(): void {
    this.topNavService.placeholder.add(UserMenu, 4);

    this.userProfileFormAuthenticationPartService.register();
    this.userProfileFormInfoPartService.register();
  }
}
