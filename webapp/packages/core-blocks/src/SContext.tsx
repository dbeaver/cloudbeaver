/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import React from 'react';

import type { IStyleRegistry, Style } from '@cloudbeaver/core-theming';

import { SContextReact } from './SContextReact.js';

export type StyleRegistry = [Style, IStyleRegistry][];

export { SContextReact } from './SContextReact.js';

type Props = {
  registry: StyleRegistry;
};

export const SContext: React.FC<React.PropsWithChildren<Props>> = function SContext({ registry, children }) {
  const context = React.useContext(SContextReact);
  const state = new Map(context.entries());

  for (const [style, styles] of registry) {
    state.set(style, [...(state.get(style) || []), styles]);
  }

  return <SContextReact.Provider value={state}>{children}</SContextReact.Provider>;
};
