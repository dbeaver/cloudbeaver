/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { ConnectionInfoResource } from '@cloudbeaver/core-connections';
import { useService } from '@cloudbeaver/core-di';

import { useDriverProperties } from './useDriverProperties.js';
import { type IDriverPropertiesPanelContext, useDriverPropertiesPanel, useDriverPropertiesPayload } from './useDriverPropertiesPanel.js';

export const DriverPropertiesCompatibility = observer<{ context: IDriverPropertiesPanelContext }>(function DriverPropertiesCompatibility({
  context,
}) {
  const propertiesPayload = useDriverPropertiesPayload(context);
  const connectionInfoResource = useService(ConnectionInfoResource);
  const propertiesState = useDriverProperties(propertiesPayload, connectionInfoResource);

  return useDriverPropertiesPanel(context, propertiesState);
});
