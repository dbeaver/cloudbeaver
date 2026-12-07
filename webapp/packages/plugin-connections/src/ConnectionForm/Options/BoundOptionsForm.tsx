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
import { type ConnectionMetadataReader, useConnectionAuthPropertiesWith, useConnectionOriginWith } from '@cloudbeaver/core-connections';

import { getOptionsAuthState, type IOptionsProps, useOptionsForm, useOptionsFormContext } from './useOptionsForm.js';

interface IBoundOptionsFormProps extends Omit<IOptionsProps, 'projectSharingReader'> {
  readers: {
    readonly projectSharing: IOptionsProps['projectSharingReader'];
    readonly connectionMetadata: ConnectionMetadataReader;
  };
}

export type BoundOptionsInputs = Omit<IBoundOptionsFormProps, 'serverConfigResource'>;

export const BoundOptionsForm = observer<IBoundOptionsFormProps>(function BoundOptionsForm({ formState, readers, ...renderInputs }) {
  const formRef = useRef<HTMLFormElement>(null);
  const context = useOptionsFormContext(formState, readers.projectSharing);
  const authProperties = useConnectionAuthPropertiesWith(readers.connectionMetadata, context.optionsPart.connectionKey);
  const origin = useConnectionOriginWith(readers.connectionMetadata, context.optionsPart.connectionKey)?.origin;
  const authState = getOptionsAuthState(context, authProperties, origin);

  useFormValidator(formState.validationTask, formRef.current);

  return useOptionsForm(renderInputs, context, authState, formRef);
});
