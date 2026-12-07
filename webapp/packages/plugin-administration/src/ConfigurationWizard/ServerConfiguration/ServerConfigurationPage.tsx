/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { RegistryContext } from '@effect/atom-react';
import { observer } from 'mobx-react-lite';
import { useContext, useSyncExternalStore } from 'react';

import { Loader, useAutoLoadWith } from '@cloudbeaver/core-blocks';

import { getServerConfigurationFormPart } from './getServerConfigurationFormPart.js';
import { ServerConfigurationPageContent, type IServerConfigurationPageBindings } from './ServerConfigurationPageContent.js';

interface IServerConfigurationPageProps {
  configurationWizard: boolean;
  bindings: IServerConfigurationPageBindings & { sessionExpiry: Parameters<typeof useAutoLoadWith>[0] };
}

export const ServerConfigurationPage = observer(function ServerConfigurationPage(props: IServerConfigurationPageProps) {
  const registry = useContext(RegistryContext);
  const { formManager, sessionExpiry } = props.bindings;
  const { formState, failure } = useSyncExternalStore(formManager.subscribe, formManager.getSnapshot, formManager.getSnapshot);
  const part =
    formState?.current && !failure && formState.configuration.effectSession.registry === registry ? getServerConfigurationFormPart(formState) : null;

  useAutoLoadWith(sessionExpiry, ServerConfigurationPage, part ?? []);

  if (failure) {
    throw failure;
  }

  if (!formState || !part) {
    return <Loader />;
  }

  return <ServerConfigurationPageContent key={formState.id} {...props} formState={formState} part={part} />;
});
