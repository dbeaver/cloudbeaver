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
import { ConnectionFormSSLPart } from './ConnectionFormSSLPart.js';

const DATA_CONTEXT_CONNECTION_FORM_SSL_PART = createDataContext<ConnectionFormSSLPart>('Connection Form SSL Part');

export function getConnectionFormSSLPart(formState: IFormState<IConnectionFormState>): ConnectionFormSSLPart {
  return formState.getPart(DATA_CONTEXT_CONNECTION_FORM_SSL_PART, () => {
    const draft = connectionDraft(formState);
    const { inputs } = draft.service;

    return new ConnectionFormSSLPart(draft, inputs.driverCatalogBootstrap, inputs.network, getConnectionFormOptionsPart(formState));
  });
}
