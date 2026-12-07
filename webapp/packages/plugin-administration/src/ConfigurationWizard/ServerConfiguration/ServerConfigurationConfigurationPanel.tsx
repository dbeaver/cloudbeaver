/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';
import { useMemo } from 'react';

import type { PlaceholderContainer } from '@cloudbeaver/core-blocks';

import type { IServerConfigurationFeatureBinding } from './Features/ServerConfigurationFeatureList.js';
import { ServerConfigurationSettingsForm } from './Form/ServerConfigurationSettingsForm.js';
import { getServerConfigurationFormPart } from './getServerConfigurationFormPart.js';
import type { ServerConfigurationFormProps } from './ServerConfigurationFormService.js';
import type { IConfigurationPlaceholderProps } from './ServerConfigurationService.js';

export const ServerConfigurationConfigurationPanel = observer(function ServerConfigurationConfigurationPanel({
  formState,
  configurationWizard,
  container,
  features,
}: ServerConfigurationFormProps & {
  container: PlaceholderContainer<IConfigurationPlaceholderProps>;
  features: Omit<IServerConfigurationFeatureBinding, 'configuration'>;
}) {
  const part = getServerConfigurationFormPart(formState);
  const configuration = part.configurationSession;
  const binding = useMemo(() => ({ ...features, configuration }), [features, configuration]);

  return (
    <ServerConfigurationSettingsForm
      configurationWizard={configurationWizard}
      state={part.state}
      editor={part.editor}
      container={container}
      features={binding}
    />
  );
});
