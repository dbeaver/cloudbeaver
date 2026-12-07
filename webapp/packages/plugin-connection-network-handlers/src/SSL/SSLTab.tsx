/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';

import { Translate } from '@cloudbeaver/core-blocks';
import { useDriverCatalogEntry } from '@cloudbeaver/core-connections';
import { useNetworkHandlerCatalog } from '@cloudbeaver/plugin-network-handlers';
import { Tab, type TabContainerTabComponent, TabIcon, TabTitle, useTab } from '@cloudbeaver/core-ui';

import { getSSLDriverHandler } from './getSSLDriverHandler.js';
import { getConnectionFormOptionsPart, type IConnectionFormProps } from '@cloudbeaver/plugin-connections';

export const SSLTab: TabContainerTabComponent<IConnectionFormProps> = observer(function SSLTab(props) {
  const { selected } = useTab(props.tabId);
  const handlers = useNetworkHandlerCatalog(selected);

  const optionsPart = getConnectionFormOptionsPart(props.formState);
  const { driver } = useDriverCatalogEntry(optionsPart.state.driverId);

  const handler = getSSLDriverHandler(handlers, driver?.applicableNetworkHandlers ?? []);

  if (!handler) {
    return null;
  }

  return (
    <Tab {...props} title={handler.description}>
      <TabIcon icon="/icons/core_blocks_padlock.svg" viewBox="0 0 16 16" />
      <TabTitle>
        <Translate token={handler.label} />
      </TabTitle>
    </Tab>
  );
});
