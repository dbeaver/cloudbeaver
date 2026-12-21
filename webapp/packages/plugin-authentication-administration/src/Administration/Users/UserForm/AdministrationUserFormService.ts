/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { AuthRolesResource } from '@cloudbeaver/core-authentication';
import { ServerConfigResource } from '@cloudbeaver/core-root';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { NotificationService } from '@cloudbeaver/core-events';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { FormBaseService, type IFormProps } from '@cloudbeaver/core-ui';

export interface IUserFormState {
  userId: string | null;
}

export type UserFormProps = IFormProps<IUserFormState>;

@injectable(() => [LocalizationService, NotificationService, EffectCompatibilityBootstrap, ServerConfigResource, AuthRolesResource])
export class AdministrationUserFormService extends FormBaseService<IUserFormState, UserFormProps> {
  constructor(
    localizationService: LocalizationService,
    notificationService: NotificationService,
    readonly effects: EffectCompatibilityBootstrap,
    readonly serverConfigResource: ServerConfigResource,
    readonly authRolesResource: AuthRolesResource,
  ) {
    super(localizationService, notificationService, 'Administration User form');
  }
}
