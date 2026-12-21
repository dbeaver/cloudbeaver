/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createDataContext } from '@cloudbeaver/core-data-context';
import type { IFormState } from '@cloudbeaver/core-ui';
import { connectionDraft } from '../ConnectionFormState.js';
import type { IConnectionFormState } from '../IConnectionFormState.js';
import { createConnectionFormOptionsPart } from './connectionFormOptionsPartFactory.js';
import type { ConnectionFormOptionsPart } from './ConnectionFormOptionsPart.js';

const DATA_CONTEXT_CONNECTION_FORM_OPTIONS_PART = createDataContext<ConnectionFormOptionsPart>('Connection Form Options Part');

export function getConnectionFormOptionsPart(formState: IFormState<IConnectionFormState>): ConnectionFormOptionsPart {
  return formState.getPart(DATA_CONTEXT_CONNECTION_FORM_OPTIONS_PART, () => {
    const { inputs } = connectionDraft(formState).service;
    return createConnectionFormOptionsPart(formState, inputs);
  });
}
