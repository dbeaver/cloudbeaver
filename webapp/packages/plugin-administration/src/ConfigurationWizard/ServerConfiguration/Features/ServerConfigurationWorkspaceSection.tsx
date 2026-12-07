/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';

import { Placeholder, type PlaceholderContainer, useTranslate } from '@cloudbeaver/core-blocks';

import type { IConfigurationPlaceholderProps } from '../ServerConfigurationService.js';
import { ServerConfigurationFeatureGroup } from './ServerConfigurationFeatureGroup.js';

export const ServerConfigurationWorkspaceSection = observer(function ServerConfigurationWorkspaceSection({
  container,
  ...props
}: IConfigurationPlaceholderProps & { container: PlaceholderContainer<IConfigurationPlaceholderProps> }) {
  const translate = useTranslate();

  return (
    <ServerConfigurationFeatureGroup title={translate('administration_server_configuration_settings_workspace')}>
      <Placeholder container={container} {...props} />
    </ServerConfigurationFeatureGroup>
  );
});
