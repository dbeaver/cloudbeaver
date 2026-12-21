/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createDataContext } from '@cloudbeaver/core-data-context';
import type { IFormState } from '@cloudbeaver/core-ui';
import type { IConnectionFormState } from '../IConnectionFormState.js';
import { getConnectionFormOptionsPart } from '../Options/getConnectionFormOptionsPart.js';
import { ConnectionFormDriverPropertiesPart } from './ConnectionFormDriverPropertiesPart.js';

const DATA_CONTEXT_CONNECTION_FORM_DRIVER_PROPERTIES_PART = createDataContext<ConnectionFormDriverPropertiesPart>(
  'Connection Form Driver Properties Part',
);

export function getConnectionFormDriverPropertiesPart(formState: IFormState<IConnectionFormState>): ConnectionFormDriverPropertiesPart {
  return formState.getPart(
    DATA_CONTEXT_CONNECTION_FORM_DRIVER_PROPERTIES_PART,
    () => new ConnectionFormDriverPropertiesPart(formState, getConnectionFormOptionsPart(formState)),
  );
}
