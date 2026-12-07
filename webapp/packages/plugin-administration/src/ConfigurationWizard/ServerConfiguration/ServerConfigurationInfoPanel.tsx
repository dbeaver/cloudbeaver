/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';
import { useAtomValue } from '@effect/atom-react';

import { Container } from '@cloudbeaver/core-blocks';

import { BoundServerConfigurationInfoForm, type IBoundServerConfigurationInfoFormProps } from './Form/BoundServerConfigurationInfoForm.js';
import { getServerConfigurationFormPart } from './getServerConfigurationFormPart.js';
import type { ServerConfigurationFormProps } from './ServerConfigurationFormService.js';

export const ServerConfigurationInfoPanel = observer(function ServerConfigurationInfoPanel({
  formState,
  configurationWizard,
  container,
}: ServerConfigurationFormProps & { container: IBoundServerConfigurationInfoFormProps['container'] }) {
  const part = getServerConfigurationFormPart(formState);
  const distributed = useAtomValue(part.configurationSession.distributed);

  return (
    <Container wrap gap grid medium keepSize>
      <BoundServerConfigurationInfoForm
        editor={part.editor}
        formState={formState}
        configurationWizard={configurationWizard}
        container={container}
        distributed={distributed}
      />
    </Container>
  );
});
