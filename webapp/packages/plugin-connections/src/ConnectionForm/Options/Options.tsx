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
import { useConnectionAuthProperties, useConnectionOrigin } from '@cloudbeaver/core-connections';

import { getOptionsAuthState, type IOptionsProps, useOptionsForm, useOptionsFormContext } from './useOptionsForm.js';

export const Options = observer<IOptionsProps>(function Options(props) {
  const formRef = useRef<HTMLFormElement>(null);
  const context = useOptionsFormContext(props.formState, props.projectSharingReader);
  const authProperties = useConnectionAuthProperties(context.optionsPart.connectionKey);
  const origin = useConnectionOrigin(context.optionsPart.connectionKey)?.origin;
  const authState = getOptionsAuthState(context, authProperties, origin);

  useFormValidator(props.formState.validationTask, formRef.current);

  return useOptionsForm(props, context, authState, formRef);
});
