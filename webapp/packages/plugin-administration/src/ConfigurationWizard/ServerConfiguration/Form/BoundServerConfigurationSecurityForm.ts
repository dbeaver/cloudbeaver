/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { createElement } from 'react';

import {
  Card,
  Container,
  type ICheckboxControlledProps,
  Placeholder,
  Switch,
  useTranslate,
  type PlaceholderComponent,
  type PlaceholderContainer,
} from '@cloudbeaver/core-blocks';
import type { IConfigurationPlaceholderProps } from '../ServerConfigurationService.js';
import { useConfigurationEditor } from '../useConfigurationEditor.js';

type ControlledSwitchProps = ICheckboxControlledProps & Pick<React.ComponentProps<typeof Switch>, 'description' | 'mod' | 'small'>;

export const BoundServerConfigurationSecurityForm: PlaceholderComponent<
  IConfigurationPlaceholderProps & { container: PlaceholderContainer<IConfigurationPlaceholderProps> }
> = observer(function BoundServerConfigurationSecurityForm({ editor, configurationWizard, container }) {
  const translate = useTranslate();
  const { draft: state } = useConfigurationEditor(editor);
  const serverConfig = state.serverConfig;

  return createElement(
    Card,
    { 'aria-label': translate('administration_configuration_wizard_configuration_security') },
    createElement(
      Container,
      { gap: true, parent: true },
      serverConfig.adminCredentialsSaveEnabled != null &&
        createElement<ControlledSwitchProps>(
          Switch,
          {
            name: 'adminCredentialsSaveEnabled',
            checked: serverConfig.adminCredentialsSaveEnabled ?? false,
            description: translate('administration_configuration_wizard_configuration_security_admin_credentials_description'),
            mod: ['primary'],
            small: true,
            onChange: value => editor.setServer('adminCredentialsSaveEnabled', value),
          },
          translate('administration_configuration_wizard_configuration_security_admin_credentials'),
        ),
      serverConfig.publicCredentialsSaveEnabled != null &&
        createElement<ControlledSwitchProps>(
          Switch,
          {
            name: 'publicCredentialsSaveEnabled',
            checked: serverConfig.publicCredentialsSaveEnabled ?? false,
            description: translate('administration_configuration_wizard_configuration_security_public_credentials_description'),
            mod: ['primary'],
            disabled: !serverConfig.adminCredentialsSaveEnabled,
            small: true,
            onChange: value => editor.setServer('publicCredentialsSaveEnabled', value),
          },
          translate('administration_configuration_wizard_configuration_security_public_credentials'),
        ),
      serverConfig.dbUserPasswordChangeEnabled != null &&
        createElement<ControlledSwitchProps>(
          Switch,
          {
            name: 'dbUserPasswordChangeEnabled',
            checked: serverConfig.dbUserPasswordChangeEnabled ?? false,
            description: translate('administration_configuration_wizard_configuration_security_db_user_password_change_description'),
            mod: ['primary'],
            small: true,
            onChange: value => editor.setServer('dbUserPasswordChangeEnabled', value),
          },
          translate('administration_configuration_wizard_configuration_security_db_user_password_change'),
        ),
      createElement(Placeholder<IConfigurationPlaceholderProps>, { container, configurationWizard, state, editor }),
    ),
  );
});
