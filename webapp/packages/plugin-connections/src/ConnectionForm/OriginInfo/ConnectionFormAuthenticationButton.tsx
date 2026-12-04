/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { AUTH_PROVIDER_LOCAL_ID } from '@cloudbeaver/core-authentication';
import { Button, getComputed, type PlaceholderComponent, useResource, useTranslate } from '@cloudbeaver/core-blocks';
import { useAuthenticationAction } from '@cloudbeaver/core-blocks/authentication';
import { ConnectionInfoAuthPropertiesResource, DatabaseAuthModelsResource, DBDriverResource } from '@cloudbeaver/core-connections';

import type { IConnectionFormProps } from '../IConnectionFormState.js';
import { getConnectionFormOptionsPart } from '../Options/getConnectionFormOptionsPart.js';

export const ConnectionFormAuthenticationButton: PlaceholderComponent<IConnectionFormProps> = observer(function ConnectionFormAuthenticationButton({
  formState,
}) {
  const translate = useTranslate();
  const optionsPart = getConnectionFormOptionsPart(formState);
  const driverMap = useResource(ConnectionFormAuthenticationButton, DBDriverResource, optionsPart.state.driverId || null);
  const connectionInfoAuthPropertiesService = useResource(
    ConnectionFormAuthenticationButton,
    ConnectionInfoAuthPropertiesResource,
    optionsPart.connectionKey,
  );

  const info = connectionInfoAuthPropertiesService.data;
  const driver = driverMap.data;
  const { data: authModel } = useResource(
    ConnectionFormAuthenticationButton,
    DatabaseAuthModelsResource,
    getComputed(() => optionsPart.state.authModelId || info?.authModel || driver?.defaultAuthModel || null),
  );

  const authentication = useAuthenticationAction({
    providerId: authModel?.requiredAuth ?? info?.requiredAuth ?? AUTH_PROVIDER_LOCAL_ID,
    onAuthenticate: () => {
      if (!optionsPart.connectionKey) {
        return;
      }

      connectionInfoAuthPropertiesService.resource.markOutdated(optionsPart.connectionKey);
    },
  });

  if (authentication.authorized) {
    return null;
  }

  return (
    <Button type="button" disabled={formState.isDisabled} variant="secondary" onClick={authentication.auth}>
      {translate('authentication_authenticate')}
    </Button>
  );
});
