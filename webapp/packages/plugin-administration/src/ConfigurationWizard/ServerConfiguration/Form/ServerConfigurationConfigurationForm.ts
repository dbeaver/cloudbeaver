/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { createElement, Fragment } from 'react';

import { type CheckboxBaseProps, type ICheckboxControlledProps, useTranslate } from '@cloudbeaver/core-blocks';

import { type IServerConfigurationFeatureProps, ServerConfigurationFeature } from '../Features/ServerConfigurationFeature.js';
import type { ConfigurationEditor } from '../ConfigurationEditor.js';
import { useConfigurationEditor } from '../useConfigurationEditor.js';

interface Props {
  editor: ConfigurationEditor;
}

export const ServerConfigurationConfigurationForm = observer<Props>(function ServerConfigurationConfigurationForm({ editor }) {
  const {
    draft: { serverConfig },
  } = useConfigurationEditor(editor);

  const translate = useTranslate();

  if (serverConfig.customConnectionsEnabled == null) {
    return null;
  }

  return createElement(
    Fragment,
    null,
    createElement<CheckboxBaseProps & ICheckboxControlledProps & IServerConfigurationFeatureProps>(
      ServerConfigurationFeature,
      {
        checked: serverConfig.customConnectionsEnabled,
        name: 'customConnectionsEnabled',
        description: translate('administration_configuration_wizard_configuration_custom_connections_description'),
        onChange: value => editor.setServer('customConnectionsEnabled', value),
      },
      translate('administration_configuration_wizard_configuration_custom_connections'),
    ),
  );
});
