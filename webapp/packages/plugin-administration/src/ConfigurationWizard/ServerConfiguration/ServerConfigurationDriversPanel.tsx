/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Container } from '@cloudbeaver/core-blocks';
import type { CommonDialogService } from '@cloudbeaver/core-dialogs';
import { RegistryContext } from '@effect/atom-react';
import { observer } from 'mobx-react-lite';
import { useContext } from 'react';

import { getServerConfigurationFormPart } from './getServerConfigurationFormPart.js';
import { ServerConfigurationDriversForm } from './ServerConfigurationDriversForm.js';
import type { ServerConfigurationFormProps } from './ServerConfigurationFormService.js';

type Props = ServerConfigurationFormProps & { dialogs: Pick<CommonDialogService, 'open'> };

export const ServerConfigurationDriversPanel = observer<Props>(function ServerConfigurationDriversPanel({ formState, dialogs }) {
  const registry = useContext(RegistryContext);
  const part = getServerConfigurationFormPart(formState);

  if (part.configurationSession.effectSession.registry !== registry) {
    return null;
  }

  return (
    <Container wrap gap grid medium keepSize>
      <ServerConfigurationDriversForm part={part} dialogs={dialogs} />
    </Container>
  );
});
