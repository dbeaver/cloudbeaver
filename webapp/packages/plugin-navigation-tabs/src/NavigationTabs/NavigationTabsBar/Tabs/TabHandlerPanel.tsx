/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createElement, type ReactElement } from 'react';

import type { ITab } from '../../ITab.js';
import { type TabHandlerSource, useTabHandler } from './useTabHandler.js';

interface Props {
  tab: ITab;
  handlerId: string;
  source: TabHandlerSource;
}

export function TabHandlerPanel({ tab, handlerId, source }: Props): ReactElement {
  const handler = useTabHandler(source, handlerId);

  return createElement(handler.getPanelComponent(), { tab, handler });
}
