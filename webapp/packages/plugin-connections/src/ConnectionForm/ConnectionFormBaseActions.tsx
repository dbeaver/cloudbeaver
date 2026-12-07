/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';
import { useContext } from 'react';

import { AUTH_PROVIDER_LOCAL_ID } from '@cloudbeaver/core-authentication';
import { Button, type PlaceholderComponent, useServerConfig, useTranslate, useAuthenticationAction } from '@cloudbeaver/core-blocks';
import { useConnectionAuthProperties, useDatabaseAuthModel, useDriverCatalogEntry } from '@cloudbeaver/core-connections';

import { ConnectionFormActionsContext } from './ConnectFormActionsContext.js';
import type { IConnectionFormProps } from './IConnectionFormState.js';
import { getConnectionFormOptionsPart } from './Options/getConnectionFormOptionsPart.js';
export const ConnectionFormBaseActions: PlaceholderComponent<IConnectionFormProps> = observer(function ConnectionFormBaseActions({ formState }) {
  const actions = useContext(ConnectionFormActionsContext);

  if (!actions) {
    throw new Error('ConnectionFormActionsContext not provided');
  }

  const translate = useTranslate();
  const optionsPart = getConnectionFormOptionsPart(formState);
  const { driver } = useDriverCatalogEntry(optionsPart.state.driverId);
  const authProperties = useConnectionAuthProperties(optionsPart.connectionKey);

  const serverConfigResource = useServerConfig();
  const authModel = useDatabaseAuthModel(optionsPart.state.authModelId || authProperties?.authModel || driver?.defaultAuthModel);

  const authentication = useAuthenticationAction({
    providerId: authModel?.requiredAuth ?? authProperties?.requiredAuth ?? AUTH_PROVIDER_LOCAL_ID,
  });

  const authorized = authentication.providerId === AUTH_PROVIDER_LOCAL_ID || authentication.authorized;
  const disableTest = serverConfigResource.data?.distributed && !!optionsPart.state.sharedCredentials;

  return (
    <>
      {actions.onCancel && (
        <Button type="button" disabled={formState.isDisabled} variant="secondary" onClick={actions.onCancel}>
          {translate('ui_processing_cancel')}
        </Button>
      )}
      {!disableTest && (
        <Button type="button" disabled={formState.isDisabled || !authorized} variant="secondary" loader onClick={actions['test']}>
          {translate('connections_connection_test')}
        </Button>
      )}
      <Button type="button" disabled={formState.isDisabled || formState.isReadOnly || !formState.isChanged} loader onClick={actions['save']}>
        {translate(formState.mode === 'edit' && !optionsPart.state.hidden ? 'ui_processing_save' : 'ui_processing_create')}
      </Button>
    </>
  );
});
