/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { Translate } from '@cloudbeaver/core-blocks';
import { SSH_TUNNEL_ID, useNetworkHandlerCatalog } from '@cloudbeaver/plugin-network-handlers';
import { Tab, type TabContainerTabComponent, TabIcon, TabTitle, useTab } from '@cloudbeaver/core-ui';
import type { IConnectionFormProps } from '@cloudbeaver/plugin-connections';

export const SSHTab: TabContainerTabComponent<IConnectionFormProps> = observer(function SSHTab(props) {
  const { selected } = useTab(props.tabId);
  const handler = useNetworkHandlerCatalog(selected).find(row => row.id === SSH_TUNNEL_ID);

  return (
    <Tab {...props} title={handler?.description}>
      <TabIcon icon="/icons/plugin_connection_shield_terminal.svg" viewBox="0 0 16 16" />
      <TabTitle>
        <Translate token={handler?.label || 'plugin_connection_network_handlers_ssh_tunnel_title'} />
      </TabTitle>
    </Tab>
  );
});
