/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';

import { Container, type PlaceholderContainer } from '@cloudbeaver/core-blocks';

import { BoundServerConfigurationSecurityForm } from './Form/BoundServerConfigurationSecurityForm.js';
import { getServerConfigurationFormPart } from './getServerConfigurationFormPart.js';
import type { ServerConfigurationFormProps } from './ServerConfigurationFormService.js';
import type { IConfigurationPlaceholderProps } from './ServerConfigurationService.js';

export const ServerConfigurationSecurityPanel = observer(function ServerConfigurationSecurityPanel({
  formState,
  configurationWizard,
  container,
}: ServerConfigurationFormProps & { container: PlaceholderContainer<IConfigurationPlaceholderProps> }) {
  const part = getServerConfigurationFormPart(formState);

  return (
    <Container wrap gap grid medium keepSize>
      <BoundServerConfigurationSecurityForm state={part.state} editor={part.editor} configurationWizard={configurationWizard} container={container} />
    </Container>
  );
});
