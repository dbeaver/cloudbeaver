/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { useAutoLoadWith, usePlaceholder } from '@cloudbeaver/core-blocks';
import type { TabContainerPanelComponent } from '@cloudbeaver/core-ui';

import { connectionDraft } from '../ConnectionFormState.js';
import type { IConnectionFormProps } from '../IConnectionFormState.js';
import { getConnectionFormOptionsPart } from './getConnectionFormOptionsPart.js';
import { OptionsEntry } from './OptionsEntry.js';

export const OptionsPanel: TabContainerPanelComponent<IConnectionFormProps> = observer(function OptionsPanel(props) {
  const { service } = connectionDraft(props.formState);
  const optionsPart = getConnectionFormOptionsPart(props.formState);
  useAutoLoadWith(service.inputs.expiry, OptionsPanel, optionsPart);
  const [presentation] = usePlaceholder({ container: service.optionsPresentationContainer, props });
  const Presentation = presentation?.component ?? OptionsEntry;

  return <Presentation {...props} />;
});
