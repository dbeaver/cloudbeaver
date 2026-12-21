/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import type { IDataContextProvider } from '@cloudbeaver/core-data-context';
import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';

import type { IAction } from '../IAction.js';
import type { IKeyBindingHandler, IKeyBindingHandlerOptions } from './IKeyBindingHandler.js';

function createKeyBindingRegistry() {
  const handlers = new Map<string, IKeyBindingHandler>();
  let retired = false;

  function addKeyBindingHandler(handler: IKeyBindingHandlerOptions): () => void {
    if (retired) {
      throw new Error('The key binding registry is closed');
    }

    const id = handler.id;

    if (handlers.has(id)) {
      throw new Error(`Key binding handler with same id (${id}) already exists`);
    }

    const entry = {
      ...handler,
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

  function getKeyBindingHandler(contexts: IDataContextProvider, action: IAction): IKeyBindingHandler | null {
    handlers: for (const handler of handlers.values()) {
      if (handler.actions.size > 0 && !handler.actions.has(action)) {
        continue;
      }

      if (handler.contexts.size > 0) {
        for (const context of handler.contexts) {
          if (!contexts.has(context)) {
            continue handlers;
          }
        }
      }

      if (handler.isBindingApplicable?.(contexts, action) !== false) {
        return handler;
      }
    }

    return null;
  }

  return {
    addKeyBindingHandler,
    getKeyBindingHandler,
    includes: (id: string, handler: IKeyBindingHandler) => handlers.get(id) === handler,
    close() {
      retired = true;
      handlers.clear();
    },
  };
}

export function acquireKeyBindingRegistry(registration: ApplicationRegistration): Context.Service.Shape<typeof KeyBindingRegistry> {
  return Context.get(registration.acquire(KeyBindingRegistry.layer, Context.empty()), KeyBindingRegistry);
}

export function registerKeyBindingHandler(registration: ApplicationRegistration, handler: IKeyBindingHandlerOptions): void {
  const registry = acquireKeyBindingRegistry(registration);
  const contribution = Layer.effectDiscard(
    Effect.acquireRelease(
      Effect.sync(() => registry.addKeyBindingHandler(handler)),
      release => Effect.sync(release),
    ),
  );

  registration.acquire(contribution, Context.empty());
}

export class KeyBindingRegistry extends Context.Service<KeyBindingRegistry, ReturnType<typeof createKeyBindingRegistry>>()(
  'cloudbeaver/KeyBindingRegistry',
) {
  static readonly layer = Layer.effect(
    this,
    Effect.acquireRelease(Effect.sync(createKeyBindingRegistry), owner => Effect.sync(owner.close)),
  );
  static readonly unscoped = createKeyBindingRegistry;
}
