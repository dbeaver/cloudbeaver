/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { AdministrationUserFormState } from '../AdministrationUserFormState.js';
import { createDataContext } from '@cloudbeaver/core-data-context';
import type { IFormState } from '@cloudbeaver/core-ui';

import type { IUserFormState } from '../AdministrationUserFormService.js';
import { UserFormInfoPart } from './UserFormInfoPart.js';

const DATA_CONTEXT_USER_FORM_INFO_PART = createDataContext<UserFormInfoPart>('User Form Info Part');

export function getUserFormInfoPart(formState: IFormState<IUserFormState>): UserFormInfoPart {
  return formState.getPart(DATA_CONTEXT_USER_FORM_INFO_PART, () => {
    const { users: usersResource, userMetadata: adminUserMetadata } = (formState as AdministrationUserFormState).commands;
    const inputs = (formState as AdministrationUserFormState).administrationUserFormService;
    const serverConfigResource = inputs.serverConfigResource;
    const authRolesResource = inputs.authRolesResource;

    return new UserFormInfoPart(authRolesResource, serverConfigResource, formState, usersResource, adminUserMetadata);
  });
}
