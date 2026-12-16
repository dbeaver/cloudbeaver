/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { TextPlaceholder, Translate } from '@cloudbeaver/core-blocks';
import { ConnectionsSettingsService } from '@cloudbeaver/core-connections';
import { useService } from '@cloudbeaver/core-di';
import type { TabHandlerPanelComponent } from '@cloudbeaver/plugin-navigation-tabs';

import type { IObjectViewerTabState } from '../IObjectViewerTabState.js';
import { ObjectViewerPanel } from './ObjectViewerPanel.js';

export const ObjectViewerPanelShield: TabHandlerPanelComponent<IObjectViewerTabState> = observer(function ObjectViewerPanelShield(props) {
  const connectionsSettingsService = useService(ConnectionsSettingsService);

  if (!connectionsSettingsService.canReadMetadata) {
    return (
      <TextPlaceholder>
        <Translate token="root_permission_denied" />
      </TextPlaceholder>
    );
  }

  return <ObjectViewerPanel {...props} />;
});
