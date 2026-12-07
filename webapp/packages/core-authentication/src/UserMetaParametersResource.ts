/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { SessionExpireService, SessionResource } from '@cloudbeaver/core-root';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { UserConnectionAuthPropertiesFragment } from '@cloudbeaver/core-sdk';

import { addUserMetaParameter, deleteUserMetaParameterById, userMetaParametersSnapshot } from './Effect/state/userMetaParameters.js';
import { UserInfoResource } from './UserInfoResource.js';

export type UserMetaParameter = UserConnectionAuthPropertiesFragment;

export interface IUserMetaParameterOptions {
  id: string;
  displayName: string;
  description?: string;
  required: boolean;
}

@injectable(() => [EffectCompatibilityBootstrap, SessionResource, UserInfoResource, SessionExpireService, LocalizationService])
export class UserMetaParametersResource {
  private readonly prerequisites;

  constructor(
    private readonly effect: EffectCompatibilityBootstrap,
    sessionResource: SessionResource,
    userInfoResource: UserInfoResource,
    sessionExpireService: SessionExpireService,
    localizationService: LocalizationService,
  ) {
    this.prerequisites = {
      sessionResource,
      userInfoResource,
      isExpired: () => sessionExpireService.expired,
      locale: () => localizationService.currentLanguage,
    };
  }

  get data(): UserMetaParameter[] {
    const session = this.effect.applicationIfInitialized?.current;

    return session?.active && !this.prerequisites.isExpired() ? [...session.registry.get(userMetaParametersSnapshot).parameters] : [];
  }

  add(options: IUserMetaParameterOptions): Promise<UserMetaParameter> {
    return addUserMetaParameter(this.effect.applicationIfInitialized?.current, this.prerequisites, options);
  }

  delete(id: string): Promise<void> {
    return deleteUserMetaParameterById(this.effect.applicationIfInitialized?.current, this.prerequisites, id);
  }
}
