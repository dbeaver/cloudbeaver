/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { useRef } from 'react';

import { useFormValidator } from '@cloudbeaver/core-blocks';
import { useConnectionAuthProperties } from '@cloudbeaver/core-connections';

import { isConnectionFormReadOnly } from '../isConnectionFormReadOnly.js';
import { getConnectionFormOptionsPart } from '../Options/getConnectionFormOptionsPart.js';
import { type IConnectionDetailsFormInputs, renderConnectionDetailsForm } from './renderConnectionDetailsForm.js';

export const BoundConnectionDetails = observer<IConnectionDetailsFormInputs>(function BoundConnectionDetails(props) {
  const { formState } = props;
  const formRef = useRef<HTMLFormElement>(null);
  const optionsPart = getConnectionFormOptionsPart(formState);
  const authProperties = useConnectionAuthProperties(optionsPart.connectionKey);
  const readonly = isConnectionFormReadOnly(formState, authProperties?.authModel);

  useFormValidator(formState.validationTask, formRef.current);

  return renderConnectionDetailsForm(props, formRef, optionsPart, readonly);
});
