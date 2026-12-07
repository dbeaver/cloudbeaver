/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { type DriverPropertiesReader, useDriverProperties } from './useDriverProperties.js';
import { type IDriverPropertiesPanelContext, useDriverPropertiesPanel, useDriverPropertiesPayload } from './useDriverPropertiesPanel.js';

interface IBoundDriverPropertiesProps {
  context: IDriverPropertiesPanelContext;
  reader: DriverPropertiesReader;
}

export const BoundDriverProperties = observer<IBoundDriverPropertiesProps>(function BoundDriverProperties({ context, reader }) {
  const propertiesPayload = useDriverPropertiesPayload(context);
  const propertiesState = useDriverProperties(propertiesPayload, reader);

  return useDriverPropertiesPanel(context, propertiesState);
});
