/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { createElement, Fragment, useCallback } from 'react';

import { type CheckboxBaseProps, type ICheckboxControlledProps, useTranslate } from '@cloudbeaver/core-blocks';
import { CONNECTION_NAVIGATOR_VIEW_SETTINGS, isNavigatorViewSettingsEqual } from '@cloudbeaver/core-root';

import type { ConfigurationEditor } from '../ConfigurationEditor.js';
import { useConfigurationEditor } from '../useConfigurationEditor.js';
import { type IServerConfigurationFeatureProps, ServerConfigurationFeature } from '../Features/ServerConfigurationFeature.js';

interface Props {
  editor: ConfigurationEditor;
}

export const ServerConfigurationNavigatorViewForm = observer<Props>(function ServerConfigurationNavigatorViewForm({ editor }) {
  const { draft: configs } = useConfigurationEditor(editor);
  const translate = useTranslate();

  const isSimpleView = isNavigatorViewSettingsEqual(configs.navigatorConfig, CONNECTION_NAVIGATOR_VIEW_SETTINGS.simple);

  const onNavigatorViewChangeHandler = useCallback(
    (value: boolean) => {
      editor.setNavigator(value ? CONNECTION_NAVIGATOR_VIEW_SETTINGS.simple : CONNECTION_NAVIGATOR_VIEW_SETTINGS.advanced);
    },
    [editor],
  );

  return createElement(
    Fragment,
    null,
    createElement<CheckboxBaseProps & ICheckboxControlledProps & IServerConfigurationFeatureProps>(
      ServerConfigurationFeature,
      {
        name: 'simpleNavigatorViewEnabled',
        checked: isSimpleView,
        description: translate('administration_configuration_wizard_configuration_navigation_tree_view_description'),
        onChange: onNavigatorViewChangeHandler,
      },
      translate('administration_configuration_wizard_configuration_navigation_tree_view'),
    ),
  );
});
