/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { FormPart, formStateContext, type IFormState } from '@cloudbeaver/core-ui';

import type { IConnectionFormState } from '../IConnectionFormState.js';
import type { IConnectionFormOriginInfoState } from './IConnectionFormOriginInfoState.js';
import {
  connectionAuthPropertiesQuery,
  DriverCatalogBootstrap,
  isConnectionInfoParamEqual,
  readDatabaseAuthModel,
} from '@cloudbeaver/core-connections';
import { AUTH_PROVIDER_LOCAL_ID, hasAuthToken } from '@cloudbeaver/core-authentication';
import { readActiveUser } from '@cloudbeaver/core-authentication/Effect/state/ActiveUserQuery.js';
import { Effect } from 'effect';
import { connectionDraft } from '../ConnectionFormState.js';
import { loadPublicAuthProviders } from '@cloudbeaver/core-authentication/Effect/state/publicAuthProviders.js';
import type { IExecutionContextProvider } from '@cloudbeaver/core-executor';
import type { LocalizationService } from '@cloudbeaver/core-localization';
import type { ConnectionFormOptionsPart } from '../Options/ConnectionFormOptionsPart.js';

const defaultStateGetter = () => ({});

export class ConnectionFormOriginInfoFormPart extends FormPart<IConnectionFormOriginInfoState, IConnectionFormState> {
  constructor(
    formState: IFormState<IConnectionFormState>,
    private readonly driverCatalogBootstrap: DriverCatalogBootstrap,
    private readonly localizationService: LocalizationService,
    private readonly optionsPart: ConnectionFormOptionsPart,
  ) {
    super(formState, defaultStateGetter());
    this.formState.formStateTask.addHandler(this.formAuthState.bind(this));
  }

  private async formAuthState(_data: IConnectionFormState, contexts: IExecutionContextProvider<IConnectionFormState>) {
    const stateContext = contexts.getContext(formStateContext);
    const draft = connectionDraft(this.formState);
    const { session } = draft.access;
    const selectedModelId = this.optionsPart.state.authModelId;
    const driverId = this.optionsPart.state.driverId;
    const key = this.optionsPart.connectionKey;

    if (!session?.active || !draft.current) {
      return;
    }

    const read = driverId ? this.driverCatalogBootstrap.captureDriver(driverId) : null;
    const isCurrent = () => {
      const current = this.optionsPart.connectionKey;

      return (
        session.active &&
        draft.current &&
        (!read || read.isCurrent()) &&
        driverId === this.optionsPart.state.driverId &&
        selectedModelId === this.optionsPart.state.authModelId &&
        (key === current || (!!key && !!current && isConnectionInfoParamEqual(key, current)))
      );
    };

    const [info, driver] = await Promise.all([
      key ? Effect.runPromise(connectionAuthPropertiesQuery.read(session, key), { signal: draft.signal }) : null,
      read?.run(draft.signal),
    ]);

    if (!isCurrent() || (key && !info)) {
      return;
    }

    const authModelId = selectedModelId ?? info?.authModel ?? driver?.defaultAuthModel;
    const [authModel, user] = await Promise.all([
      authModelId ? readDatabaseAuthModel(session, authModelId) : undefined,
      Effect.runPromise(readActiveUser(session), { signal: draft.signal }),
    ]);

    const providerId = authModel?.requiredAuth ?? info?.requiredAuth ?? AUTH_PROVIDER_LOCAL_ID;

    if (!isCurrent()) {
      return;
    }

    if (!hasAuthToken(user, providerId)) {
      const provider = (await loadPublicAuthProviders(session, false, isCurrent)).find(provider => provider.id === providerId);

      if (!isCurrent()) {
        return;
      }

      const message = this.localizationService.translate('plugin_connections_connection_cloud_auth_required', undefined, {
        providerLabel: provider?.label,
      });

      stateContext.setInfo(message);
      stateContext.readonly = this.formState.mode === 'edit';
    }
  }

  protected override async loader(): Promise<void> {}

  protected override async saveChanges(): Promise<void> {}
}
