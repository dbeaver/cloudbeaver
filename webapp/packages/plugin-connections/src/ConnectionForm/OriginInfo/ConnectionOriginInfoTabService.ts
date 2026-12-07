/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { ConnectionOrigins, isLocalConnection } from '@cloudbeaver/core-connections';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';

import { ConnectionFormService } from '../ConnectionFormService.js';
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { getConnectionFormOptionsPart } from '../Options/getConnectionFormOptionsPart.js';
export const ConnectionFormAuthenticationAction = importLazyComponent(() =>
  import('./ConnectionFormAuthenticationAction.js').then(m => m.ConnectionFormAuthenticationAction),
);

const OriginInfo = importLazyComponent(() => import('./OriginInfo.js').then(m => m.OriginInfo));
const OriginInfoTab = importLazyComponent(() => import('./OriginInfoTab.js').then(m => m.OriginInfoTab));

@injectable(() => [ConnectionFormService, ConnectionOrigins])
export class ConnectionOriginInfoTabService extends Bootstrap {
  constructor(
    private readonly connectionFormService: ConnectionFormService,
    private readonly connectionOrigins: ConnectionOrigins,
  ) {
    super();
  }

  override register(): void {
    this.connectionFormService.parts.add({
      key: 'origin',
      icon: '/icons/core_blocks_globe.svg',
      order: 5,
      tab: () => OriginInfoTab,
      panel: () => OriginInfo,
      getLoader: (context, props) => {
        const optionsPart = props?.formState ? getConnectionFormOptionsPart(props.formState) : null;
        const key = optionsPart?.connectionKey;

        if (!key) {
          return [];
        }

        return this.connectionOrigins.loader(key);
      },
      isHidden: (tabId, props) => {
        const optionsPart = props?.formState ? getConnectionFormOptionsPart(props.formState) : null;
        const key = optionsPart?.connectionKey;
        const origin = key ? this.connectionOrigins.get(key)?.origin : undefined;

        return !origin || isLocalConnection(origin);
      },
    });

    this.connectionFormService.actionsContainer.add(ConnectionFormAuthenticationAction, 0);
  }
}
