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
import { ConnectionFormSSHPart } from './ConnectionFormSSHPart.js';

const DATA_CONTEXT_CONNECTION_FORM_SSH_PART = createDataContext<ConnectionFormSSHPart>('Connection Form SSH Part');

export function getConnectionFormSSHPart(formState: IFormState<IConnectionFormState>): ConnectionFormSSHPart {
  return formState.getPart(DATA_CONTEXT_CONNECTION_FORM_SSH_PART, () => {
    const draft = connectionDraft(formState);
    return new ConnectionFormSSHPart(draft, draft.service.inputs.network, getConnectionFormOptionsPart(formState));
  });
}
