/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2024 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createElement, type ReactElement } from 'react';

import type { ITab } from '../../ITab.js';
import { type TabHandlerSource, useTabHandler } from './useTabHandler.js';

interface IProps {
  tab: ITab;
  handlerId: string;
  source: TabHandlerSource;
  onSelect: (tabId: string) => void;
  onClose?: (tabId: string) => void;
}

export function TabHandlerTab({ tab, handlerId, source, onSelect, onClose }: IProps): ReactElement {
  const handler = useTabHandler(source, handlerId);

  return createElement(handler.getTabComponent(), { tab, handler, onSelect, onClose });
}
