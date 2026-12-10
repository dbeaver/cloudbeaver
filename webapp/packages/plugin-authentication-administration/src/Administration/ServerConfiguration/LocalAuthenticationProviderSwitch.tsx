/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { runInAction } from 'mobx';
import { observer } from 'mobx-react-lite';
import { useContext } from 'react';

import { Switch } from '@dbeaver/ui-kit';

import { AdministrationScreenService } from '@cloudbeaver/core-administration';
import { AUTH_PROVIDER_LOCAL_V2_ID, isLocalAuthProvider } from '@cloudbeaver/core-authentication';
import { ConfirmationDialog, Field, FormContext } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { ServerConfigResource } from '@cloudbeaver/core-root';
import type { IServerConfig } from '@cloudbeaver/plugin-administration';

interface Props {
  providerId: string;
  controlId: string;
  serverConfig: IServerConfig;
  describedBy?: string;
  disabled: boolean;
}

export const LocalAuthenticationProviderSwitch = observer<Props>(function LocalAuthenticationProviderSwitch({
  providerId,
  controlId,
  serverConfig,
  describedBy,
  disabled,
}) {
  const form = useContext(FormContext);
  const commonDialogService = useService(CommonDialogService);
  const administrationScreenService = useService(AdministrationScreenService);
  const serverConfigResource = useService(ServerConfigResource);
  const checked = serverConfig.enabledAuthProviders?.includes(providerId) ?? false;

  async function change(enable: boolean) {
    if (enable && !administrationScreenService.isConfigurationMode && !serverConfigResource.enabledAuthProviders.includes(providerId)) {
      const { status } = await commonDialogService.open(ConfirmationDialog, {
        title: 'authentication_administration_local_provider_change_title',
        message:
          providerId === AUTH_PROVIDER_LOCAL_V2_ID
            ? 'authentication_administration_local_provider_enable_v2'
            : 'authentication_administration_local_provider_enable_legacy',
        confirmActionText: 'ui_continue',
      });

      if (status !== DialogueStateResult.Resolved) {
        return;
      }
    }

    runInAction(() => {
      if (!serverConfig.enabledAuthProviders) {
        return;
      }

      // Keep other sign-in methods and let either local provider be turned off.
      const providers = serverConfig.enabledAuthProviders.filter(id => (enable ? !isLocalAuthProvider(id) : id !== providerId));
      serverConfig.enabledAuthProviders = enable ? [...providers, providerId] : providers;

      form?.change(enable, 'enabledAuthProviders');
    });
  }

  return (
    <Field className="switch-field">
      <Switch.Provider id={controlId} className="switch-body" checked={checked} disabled={disabled}>
        <Switch.Track />
        <Switch.Input aria-labelledby={`${controlId}-label`} aria-describedby={describedBy} onChange={event => change(event.target.checked)} />
        <Switch.Thumb />
      </Switch.Provider>
    </Field>
  );
});
