/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createDataContext } from '@cloudbeaver/core-data-context';
import type { IFormState } from '@cloudbeaver/core-ui';
import { connectionDraft, getConnectionFormOptionsPart, type IConnectionFormState } from '@cloudbeaver/plugin-connections';
import { ConnectionFormAccessPart } from './ConnectionFormAccessPart.js';

const DATA_CONTEXT_CONNECTION_FORM_ACCESS_PART = createDataContext<ConnectionFormAccessPart>('Connection Form Access Part');

export function getConnectionFormAccessPart(formState: IFormState<IConnectionFormState>): ConnectionFormAccessPart {
  return formState.getPart(
    DATA_CONTEXT_CONNECTION_FORM_ACCESS_PART,
    () => new ConnectionFormAccessPart(connectionDraft(formState), getConnectionFormOptionsPart(formState)),
  );
}
