/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { Suspense } from 'react';

import { Placeholder, useResource, useTranslate, useFormCustomInputValidation } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { ServerConfigResource } from '@cloudbeaver/core-root';
import type { IFormState } from '@cloudbeaver/core-ui';

import type { IServerConfigurationPageState } from '../IServerConfigurationPageState.js';
import { ServerConfigurationService } from '../ServerConfigurationService.js';
import { ServerConfigurationExtraFieldsSkeleton } from './ServerConfigurationExtraFieldsSkeleton.js';
import { ServerConfigurationInfoFields } from './ServerConfigurationInfoFields.js';
import { isIp } from '@cloudbeaver/core-utils';

interface Props {
  state: IServerConfigurationPageState;
  formState: IFormState<null>;
  configurationWizard: boolean;
}

export const ServerConfigurationInfoForm = observer<Props>(function ServerConfigurationInfoForm({ state, formState, configurationWizard }) {
  const serverConfigLoader = useResource(ServerConfigurationInfoForm, ServerConfigResource, undefined);
  const serverConfigurationService = useService(ServerConfigurationService);
  const translate = useTranslate();
  const { ref: validation } = useFormCustomInputValidation<string, HTMLTextAreaElement>(value => {
    const currentHost = window.location.host;

    if (!isIp(window.location.hostname) && value.trim() && !value.includes(currentHost)) {
      return translate('administration_configuration_wizard_configuration_supported_hosts_warning', undefined, { host: currentHost });
    }

    return null;
  });

  function constructSupportedHostsExample() {
    const exampleWithPort = serverConfigLoader.data?.distributed ? 'localhost' : 'localhost:5000';

    return `example.com\n${exampleWithPort}`;
  }

  return (
    <ServerConfigurationInfoFields
      serverConfig={state.serverConfig}
      supportedHostsRef={validation}
      supportedHostsExample={constructSupportedHostsExample()}
    >
      <Suspense fallback={<ServerConfigurationExtraFieldsSkeleton />}>
        <Placeholder
          container={serverConfigurationService.serverInfoContainer}
          configurationWizard={configurationWizard}
          state={state}
          formState={formState}
        />
      </Suspense>
    </ServerConfigurationInfoFields>
  );
});
