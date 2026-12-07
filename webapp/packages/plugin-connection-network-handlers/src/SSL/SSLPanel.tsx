/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import type { FC } from 'react';

import { useAutoLoad } from '@cloudbeaver/core-blocks';
import { useDriverCatalogEntry } from '@cloudbeaver/core-connections';
import { useNetworkHandlerCatalog } from '@cloudbeaver/plugin-network-handlers';
import type { TabContainerTabComponent } from '@cloudbeaver/core-ui';

import { getSSLDriverHandler } from './getSSLDriverHandler.js';
import { SSL } from './SSL.js';
import { SSLDescription } from './SSLDescription.js';
import { getConnectionFormSSLPart } from './getConnectionFormSSLPart.js';
import { getConnectionFormOptionsPart, type IConnectionFormProps } from '@cloudbeaver/plugin-connections';

export function createSSLPanel(
  Description: FC,
  useLoadSSLPart = useAutoLoad,
  SSLContent: typeof SSL = SSL,
): TabContainerTabComponent<IConnectionFormProps> {
  return observer<Parameters<TabContainerTabComponent<IConnectionFormProps>>[0]>(function SSLPanel(props) {
    const handlers = useNetworkHandlerCatalog(false);
    const optionsPart = getConnectionFormOptionsPart(props.formState);
    const { driver } = useDriverCatalogEntry(optionsPart.state.driverId);

    const handler = getSSLDriverHandler(handlers, driver?.applicableNetworkHandlers ?? []);
    const sslPart = getConnectionFormSSLPart(props.formState);

    useLoadSSLPart(SSLPanel, sslPart);

    if (!handler || !sslPart.state) {
      return null;
    }

    return <SSLContent {...props} handler={handler} handlerState={sslPart.state} descriptionSlot={<Description />} />;
  });
}

export const SSLPanel = createSSLPanel(SSLDescription);
