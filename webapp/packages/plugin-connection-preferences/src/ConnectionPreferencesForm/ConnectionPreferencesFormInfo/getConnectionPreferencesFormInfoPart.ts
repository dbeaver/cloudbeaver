/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { ConnectionPreferencesFormState } from '../ConnectionPreferencesFormState.js';
import { createDataContext } from '@cloudbeaver/core-data-context';
import type { IFormState } from '@cloudbeaver/core-ui';

import { ConnectionPreferencesFormInfoPart } from './ConnectionPreferencesFormInfoPart.js';
import type { IConnectionPreferencesFormState } from '../IConnectionPreferencesFormState.js';

const DATA_CONTEXT_CONNECTION_PREFERENCES_FORM_INFO_PART = createDataContext<ConnectionPreferencesFormInfoPart>('Connection Preferences Info Part');

export function getConnectionPreferencesFormInfoPart(formState: IFormState<IConnectionPreferencesFormState>): ConnectionPreferencesFormInfoPart {
  if (!(formState instanceof ConnectionPreferencesFormState)) {
    throw new Error('Connection preferences require a connection preferences draft');
  }

  return formState.getPart(
    DATA_CONTEXT_CONNECTION_PREFERENCES_FORM_INFO_PART,
    () => new ConnectionPreferencesFormInfoPart(formState, formState.lifetime),
  );
}
