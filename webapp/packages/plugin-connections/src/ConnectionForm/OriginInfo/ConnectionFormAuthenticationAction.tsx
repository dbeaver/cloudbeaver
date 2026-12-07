/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import type { PlaceholderComponent } from '@cloudbeaver/core-blocks';
import { useConnectionAuthProperties, useDatabaseAuthModel, useDriverCatalogEntry } from '@cloudbeaver/core-connections';

import type { IConnectionFormProps } from '../IConnectionFormState.js';
import { getConnectionFormOptionsPart } from '../Options/getConnectionFormOptionsPart.js';
import { ConnectionFormAuthenticationButton } from './ConnectionFormAuthenticationButton.js';

export const ConnectionFormAuthenticationAction: PlaceholderComponent<IConnectionFormProps> = observer(function ConnectionFormAuthenticationAction({
  formState,
}) {
  const optionsPart = getConnectionFormOptionsPart(formState);
  const { driver } = useDriverCatalogEntry(optionsPart.state.driverId);
  const authProperties = useConnectionAuthProperties(optionsPart.connectionKey);
  const authModel = useDatabaseAuthModel(optionsPart.state.authModelId || authProperties?.authModel || driver?.defaultAuthModel);

  if (!authModel?.requiredAuth && !authProperties?.requiredAuth) {
    return null;
  }

  return <ConnectionFormAuthenticationButton formState={formState} />;
});
