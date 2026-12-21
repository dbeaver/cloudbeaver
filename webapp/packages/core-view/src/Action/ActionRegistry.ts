/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import type { IDataContextProvider } from '@cloudbeaver/core-data-context';
import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { isNotNullDefined } from '@dbeaver/js-helpers';

import { DATA_CONTEXT_MENU } from '../Menu/DATA_CONTEXT_MENU.js';
import type { IAction } from './IAction.js';
import type { IActionHandler, IActionHandlerOptions } from './IActionHandler.js';

function createActionRegistry() {
  const handlers = new Map<string, IActionHandler>();
  let retired = false;

  function addHandler(handler: IActionHandlerOptions): () => void {
    if (retired) {
      throw new Error('The action registry is closed');
    }

    const id = handler.id;

    if (handlers.has(id)) {
      throw new Error(`Action handler with same id (${id}) already exists`);
    }

    const entry = {
      ...handler,
      menus: new Set(handler.menus),
      actions: new Set(handler.actions),
      contexts: new Set(handler.contexts),
    };

    handlers.set(id, entry);

    return () => {
      if (handlers.get(id) === entry) {
        handlers.delete(id);
      }
    };
  }

  function getHandler(contexts: IDataContextProvider, action: IAction): IActionHandler | null {
    handlers: for (const handler of handlers.values()) {
      if (handler.actions.size > 0) {
        if (!handler.actions.has(action)) {
          continue;
        }
      }

      if (handler.contexts.size > 0) {
        for (const context of handler.contexts) {
          if (!contexts.has(context)) {
            continue handlers;
          }
        }
      }

      const menu = contexts.getOwn(DATA_CONTEXT_MENU);

      if (handler.menus.size > 0) {
        if (!isNotNullDefined(menu) || !handler.menus.has(menu)) {
          continue;
        }
      }

      if (handler.isActionApplicable?.(contexts, action) !== false) {
        return handler;
      }
    }

    return null;
  }

  return {
    addHandler,
    getHandler,
    includes: (id: string, handler: IActionHandler) => handlers.get(id) === handler,
    close() {
      retired = true;
      handlers.clear();
    },
  };
}

export class ActionRegistry extends Context.Service<ActionRegistry, ReturnType<typeof createActionRegistry>>()('cloudbeaver/ActionRegistry') {
  static readonly layer = Layer.effect(
    this,
    Effect.acquireRelease(Effect.sync(createActionRegistry), owner => Effect.sync(owner.close)),
  );
  static readonly unscoped = createActionRegistry;
}

export function acquireActionRegistry(registration: ApplicationRegistration): Context.Service.Shape<typeof ActionRegistry> {
  return Context.get(registration.acquire(ActionRegistry.layer, Context.empty()), ActionRegistry);
}

export function registerActionHandler(registration: ApplicationRegistration, handler: IActionHandlerOptions): void {
  const actions = acquireActionRegistry(registration);
  const contribution = Layer.effectDiscard(
    Effect.acquireRelease(
      Effect.sync(() => actions.addHandler(handler)),
      release => Effect.sync(release),
    ),
  );

  registration.acquire(contribution, Context.empty());
}
