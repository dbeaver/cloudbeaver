/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { AUTH_PROVIDER_LOCAL_ID } from '@cloudbeaver/core-authentication';
import { Button, type PlaceholderComponent, useTranslate, useAuthenticationAction } from '@cloudbeaver/core-blocks';
import {
  connectionAuthPropertiesQuery,
  isConnectionInfoParamEqual,
  useConnectionAuthProperties,
  useDatabaseAuthModel,
  useDriverCatalogEntry,
} from '@cloudbeaver/core-connections';
import { connectionDraft } from '../ConnectionFormState.js';

import type { IConnectionFormProps } from '../IConnectionFormState.js';
import { getConnectionFormOptionsPart } from '../Options/getConnectionFormOptionsPart.js';

export const ConnectionFormAuthenticationButton: PlaceholderComponent<IConnectionFormProps> = observer(function ConnectionFormAuthenticationButton({
  formState,
}) {
  const translate = useTranslate();
  const optionsPart = getConnectionFormOptionsPart(formState);
  const { driver } = useDriverCatalogEntry(optionsPart.state.driverId);
  const draft = connectionDraft(formState);
  const key = optionsPart.connectionKey;

  const info = useConnectionAuthProperties(optionsPart.connectionKey);
  const authModel = useDatabaseAuthModel(optionsPart.state.authModelId || info?.authModel || driver?.defaultAuthModel);

  const authentication = useAuthenticationAction({
    providerId: authModel?.requiredAuth ?? info?.requiredAuth ?? AUTH_PROVIDER_LOCAL_ID,
    onAuthenticate: () => {
      if (!draft.current || !key || !optionsPart.connectionKey || !isConnectionInfoParamEqual(key, optionsPart.connectionKey)) {
        return;
      }

      connectionAuthPropertiesQuery.entry(draft.access.session, key).invalidate();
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
