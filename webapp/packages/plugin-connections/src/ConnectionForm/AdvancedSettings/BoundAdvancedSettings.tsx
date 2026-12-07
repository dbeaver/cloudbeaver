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
import { type ConnectionMetadataReader, useConnectionAuthPropertiesWith } from '@cloudbeaver/core-connections';

import { getConnectionFormOptionsPart } from '../Options/getConnectionFormOptionsPart.js';
import { type IAdvancedSettingsFormInputs, renderAdvancedSettingsForm, useAdvancedSettingsFormState } from './advancedSettingsForm.js';

interface IBoundAdvancedSettingsProps extends IAdvancedSettingsFormInputs {
  connectionMetadataReader: ConnectionMetadataReader;
}

export const BoundAdvancedSettings = observer<IBoundAdvancedSettingsProps>(function BoundAdvancedSettings({ connectionMetadataReader, ...props }) {
  const { formState } = props;
  const formRef = useRef<HTMLFormElement>(null);
  const optionsPart = getConnectionFormOptionsPart(formState);
  const authProperties = useConnectionAuthPropertiesWith(connectionMetadataReader, optionsPart.connectionKey);
  const settings = useAdvancedSettingsFormState(formState, optionsPart, authProperties);

  useFormValidator(formState.validationTask, formRef.current);

  return renderAdvancedSettingsForm(props, formRef, settings);
});
