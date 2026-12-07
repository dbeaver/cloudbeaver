/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { Translate } from '@cloudbeaver/core-blocks';
import { Tab, type TabContainerTabComponent, TabIcon, TabTitle } from '@cloudbeaver/core-ui';

import type { IConnectionFormProps } from '../IConnectionFormState.js';
import { useConnectionOrigin } from '@cloudbeaver/core-connections';
import { getConnectionFormOptionsPart } from '../Options/getConnectionFormOptionsPart.js';
export const OriginInfoTab: TabContainerTabComponent<IConnectionFormProps> = observer(function OriginInfoTab({ formState, ...rest }) {
  const optionsPart = getConnectionFormOptionsPart(formState);
  const origin = useConnectionOrigin(optionsPart.connectionKey)?.origin;

  const title = origin?.displayName || 'Origin';

  return (
    <Tab {...rest} title={title}>
      <TabIcon icon="/icons/core_blocks_globe.svg" viewBox="0 0 16 16" />
      <TabTitle>
        <Translate token={title} />
      </TabTitle>
    </Tab>
  );
});
