/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';

import type { IUserDataStorage } from '../IUserDataStorage.js';
import { LocalUserDataStorage } from '../LocalUserDataStorage.js';
import { UserDataService } from '../UserDataService.js';
import { UserInfoResource } from '../UserInfoResource.js';
import { UserConfigurationStore } from './UserConfigurationStore.js';

@injectable(() => [UserInfoResource, UserDataService, LocalUserDataStorage])
export class UserConfigurationStorage implements IUserDataStorage<UserConfigurationStore> {
  constructor(
    private readonly userInfoResource: UserInfoResource,
    private readonly userDataService: UserDataService,
    private readonly localUserDataStorage: LocalUserDataStorage,
  ) {}

  isAvailable(): boolean {
    return this.userInfoResource.isAuthenticated();
  }

  createStore(getUserId: () => string): UserConfigurationStore {
    return new UserConfigurationStore(getUserId, this.userDataService.registerStorage(this.localUserDataStorage));
  }
}
