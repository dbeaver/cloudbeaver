/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';

import { FieldCheckbox, GroupTitle, Radio, RadioGroup, useAutoLoad, useTranslate } from '@cloudbeaver/core-blocks';
import { CONNECTION_NAVIGATOR_VIEW_SETTINGS, isNavigatorViewSettingsEqual } from '@cloudbeaver/core-root';
import { getConnectionFormOptionsPart, type ConnectionFormContainerProps } from '@cloudbeaver/plugin-connections';

import { getConnectionViewPart } from './getConnectionViewPart.js';

export const ConnectionViewForm = observer<
  ConnectionFormContainerProps & {
    view: Parameters<typeof getConnectionViewPart>[1];
    settings: Parameters<typeof getConnectionViewPart>[2];
    defaults: Parameters<typeof getConnectionViewPart>[3];
  }
>(function ConnectionViewForm({ formState, view, settings, defaults }) {
  const translate = useTranslate();
  const optionsFormPart = getConnectionFormOptionsPart(formState);
  const viewFormPart = getConnectionViewPart(formState, view, settings, defaults);

  useAutoLoad(ConnectionViewForm, [optionsFormPart, viewFormPart]);

  const isSimple = isNavigatorViewSettingsEqual(viewFormPart.state, CONNECTION_NAVIGATOR_VIEW_SETTINGS.simple);
  const disabled = formState.isDisabled;

  function changeView() {
    const view = isSimple ? CONNECTION_NAVIGATOR_VIEW_SETTINGS.advanced : CONNECTION_NAVIGATOR_VIEW_SETTINGS.simple;
    viewFormPart.state = { ...viewFormPart.state, ...view };
  }

  return (
    <div className="tw:flex tw:flex-col tw:gap-2">
      <GroupTitle>{translate('plugin_connection_view_default')}</GroupTitle>
      <RadioGroup
        name="conection_view"
        aria-label={translate('plugin_connection_view_default')}
        value={isSimple ? 'simple' : 'advanced'}
        onChange={changeView}
      >
        <Radio value="simple" disabled={disabled} title={translate('plugin_connection_view_option_simple_description')} small keepSize>
          {translate('plugin_connection_view_option_simple')}
        </Radio>
        <Radio value="advanced" disabled={disabled} title={translate('plugin_connection_view_option_advanced_description')} small keepSize>
          {translate('plugin_connection_view_option_advanced')}
        </Radio>
      </RadioGroup>

      <FieldCheckbox disabled={disabled} name="showSystemObjects" state={viewFormPart.state}>
        {translate('plugin_connection_view_option_show_system_objects')}
      </FieldCheckbox>
    </div>
  );
});
