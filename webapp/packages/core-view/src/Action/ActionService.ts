/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { IDataContextProvider } from '@cloudbeaver/core-data-context';
import { injectable } from '@cloudbeaver/core-di';

import { ActionRegistry } from './ActionRegistry.js';
import type { IAction } from './IAction.js';
import type { IActionHandler, IActionHandlerOptions } from './IActionHandler.js';
import type { IActionItem } from './IActionItem.js';
import { KeyBindingService } from './KeyBinding/KeyBindingService.js';
import { resolveActionItem } from './resolveActionItem.js';

@injectable(() => [KeyBindingService])
export class ActionService {
  constructor(
    private readonly keyBindingService: KeyBindingService,
    private readonly registry = ActionRegistry.unscoped(),
  ) {}

  activateAction(context: IDataContextProvider, action: IAction): void {
    this.getAction(context, action)?.activate();
  }

  addHandler(handler: IActionHandlerOptions): void {
    this.registry.addHandler(handler);
  }

  getHandler(contexts: IDataContextProvider, action: IAction): IActionHandler | null {
    return this.registry.getHandler(contexts, action);
  }

  getAction(context: IDataContextProvider, action: IAction): IActionItem | null {
    return resolveActionItem(
      context,
      action,
      this.getHandler(context, action),
      (id, handler) => this.registry.includes(id, handler),
      this.keyBindingService,
      (id, binding) => this.keyBindingService.hasKeyBindingHandler(id, binding),
    );
  }
}
