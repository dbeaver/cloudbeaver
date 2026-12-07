/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createDataContext } from '@cloudbeaver/core-data-context';
import type { IFormState } from '@cloudbeaver/core-ui';

import type { ServerConfigurationFormPart } from './ServerConfigurationFormPart.js';

export const DATA_CONTEXT_SERVER_CONFIGURATION_FORM_PART = createDataContext<ServerConfigurationFormPart>('Server Configuration form Part');

export function getServerConfigurationFormPart(formState: IFormState<null>): ServerConfigurationFormPart {
  const part = formState.dataContext.getOwn(DATA_CONTEXT_SERVER_CONFIGURATION_FORM_PART);

  if (!part) {
    throw new Error('Configuration part construction is not bound to this form');
  }

  return part;
}
