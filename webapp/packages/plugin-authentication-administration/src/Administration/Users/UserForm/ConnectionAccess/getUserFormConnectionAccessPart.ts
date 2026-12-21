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
import { getUserFormInfoPart } from '../Info/getUserFormInfoPart.js';
import { UserFormConnectionAccessPart } from './UserFormConnectionAccessPart.js';

const DATA_CONTEXT_USER_FORM_CONNECTION_ACCESS_PART = createDataContext<UserFormConnectionAccessPart>('User Form Connection Access Part');

export function getUserFormConnectionAccessPart(formState: IFormState<IUserFormState>): UserFormConnectionAccessPart {
  return formState.getPart(DATA_CONTEXT_USER_FORM_CONNECTION_ACCESS_PART, () => {
    const userFormInfoPart = getUserFormInfoPart(formState);

    return new UserFormConnectionAccessPart(formState as AdministrationUserFormState, userFormInfoPart);
  });
}
