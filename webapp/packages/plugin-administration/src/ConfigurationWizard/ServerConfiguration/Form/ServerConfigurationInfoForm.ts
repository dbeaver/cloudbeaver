/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createElement, type ReactElement } from 'react';
import { useAtomValue } from '@effect/atom-react';

import { useService } from '@cloudbeaver/core-di';
import { useServerConfigurationState } from '@cloudbeaver/core-root/ServerConfiguration/react/useServerConfigurationState.js';

import { ServerConfigurationService } from '../ServerConfigurationService.js';
import { BoundServerConfigurationInfoForm, type IBoundServerConfigurationInfoFormProps } from './BoundServerConfigurationInfoForm.js';

export function ServerConfigurationInfoForm(props: Omit<IBoundServerConfigurationInfoFormProps, 'container' | 'distributed'>): ReactElement {
  const distributed = useAtomValue(useServerConfigurationState().distributed);
  const serverConfigurationService = useService(ServerConfigurationService);

  return createElement(BoundServerConfigurationInfoForm, { ...props, distributed, container: serverConfigurationService.serverInfoContainer });
}
