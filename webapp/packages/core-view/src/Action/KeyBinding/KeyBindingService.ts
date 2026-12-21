/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { IDataContextProvider } from '@cloudbeaver/core-data-context';
import { injectable } from '@cloudbeaver/core-di';

import type { IAction } from '../../Action/IAction.js';
import type { IKeyBindingHandler, IKeyBindingHandlerOptions } from './IKeyBindingHandler.js';
import { KeyBindingRegistry } from './KeyBindingRegistry.js';

@injectable()
export class KeyBindingService {
  constructor(private readonly registry = KeyBindingRegistry.unscoped()) {}

  addKeyBindingHandler(handler: IKeyBindingHandlerOptions): void {
    this.registry.addKeyBindingHandler(handler);
  }

  getKeyBindingHandler(contexts: IDataContextProvider, action: IAction): IKeyBindingHandler | null {
    return this.registry.getKeyBindingHandler(contexts, action);
  }

  hasKeyBindingHandler(id: string, handler: IKeyBindingHandler): boolean {
    return this.registry.includes(id, handler);
  }
}
