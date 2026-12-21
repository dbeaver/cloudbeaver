/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createContext } from 'react';

import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';

import { acquireActionRegistry } from '../Action/ActionRegistry.js';
import { acquireKeyBindingRegistry } from '../Action/KeyBinding/KeyBindingRegistry.js';
import { type IActionItemReader, resolveActionItem } from '../Action/resolveActionItem.js';
import { acquireActiveViewOwner } from './ActiveViewOwner.js';
import type { ViewFocus } from './useActiveViewWith.js';

interface ICaptureViewBindings {
  readonly actions: IActionItemReader;
  readonly focus: ViewFocus;
}

export const CaptureViewBindingsContext = createContext<ICaptureViewBindings | null>(null);

export function acquireCaptureViewBindings(registration: ApplicationRegistration): ICaptureViewBindings {
  const actions = acquireActionRegistry(registration);
  const bindings = acquireKeyBindingRegistry(registration);

  return {
    actions: {
      getAction: (context, action) =>
        resolveActionItem(context, action, actions.getHandler(context, action), actions.includes, bindings, bindings.includes),
    },
    focus: acquireActiveViewOwner(registration),
  };
}
