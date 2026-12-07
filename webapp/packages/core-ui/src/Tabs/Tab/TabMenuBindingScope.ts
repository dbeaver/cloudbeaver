/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createContext, createElement, type PropsWithChildren, type ReactElement, useContext, useMemo } from 'react';

import type { IMenuBinding } from '@cloudbeaver/core-view';

import { type ITabsContext, TabsContext } from '../TabsContext.js';

export const TabMenuBindingContext = createContext<{ state: ITabsContext; binding: IMenuBinding } | undefined>(undefined);

export function TabMenuBindingScope({ binding, children }: PropsWithChildren<{ binding?: IMenuBinding }>): ReactElement {
  const state = useContext(TabsContext);
  const scope = useMemo(() => (state && binding ? { state, binding } : undefined), [state, binding]);

  return createElement(TabMenuBindingContext.Provider, { value: scope }, children);
}
