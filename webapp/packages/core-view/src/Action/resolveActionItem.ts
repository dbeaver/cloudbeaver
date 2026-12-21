/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { IDataContextProvider } from '@cloudbeaver/core-data-context';

import { ActionItem } from './ActionItem.js';
import type { IAction } from './IAction.js';
import type { IActionHandler } from './IActionHandler.js';
import type { IActionItem } from './IActionItem.js';
import type { IKeyBindingHandler } from './KeyBinding/IKeyBindingHandler.js';

export interface IActionItemReader {
  getAction(context: IDataContextProvider, action: IAction): IActionItem | null;
}

export function resolveActionItem(
  context: IDataContextProvider,
  action: IAction,
  handler: IActionHandler | null,
  isActionCurrent: (id: string, handler: IActionHandler) => boolean,
  bindings: { getKeyBindingHandler(context: IDataContextProvider, action: IAction): IKeyBindingHandler | null },
  isBindingCurrent: (id: string, handler: IKeyBindingHandler) => boolean,
): IActionItem | null {
  if (!handler) {
    return null;
  }

  const binding = bindings.getKeyBindingHandler(context, action);
  const id = handler.id;
  const bindingId = binding?.id;
  const isKeyBindingCurrent = binding && bindingId !== undefined ? () => isBindingCurrent(bindingId, binding) : undefined;

  return new ActionItem(action, handler, binding, context, () => isActionCurrent(id, handler), isKeyBindingCurrent);
}
