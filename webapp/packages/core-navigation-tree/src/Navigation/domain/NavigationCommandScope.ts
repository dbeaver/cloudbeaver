/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import type { NavigationCommandOperation } from './NavigationCommandImpact.js';
import type { NavigationNodeRef } from './NavigationIdentity.js';
import { NavigationInvalidCommand } from './errors/NavigationInvalidCommand.js';

export class NavigationCommandScope extends Context.Service<NavigationCommandScope>()('cloudbeaver/NavigationCommandScope', {
  make: (isCurrent: (ref: NavigationNodeRef) => boolean) =>
    Effect.sync(() => {
      const check = (operation: NavigationCommandOperation, nodes: readonly NavigationNodeRef[]) =>
        nodes.every(isCurrent) ? null : new NavigationInvalidCommand({ operation, reason: 'UnavailableIdentity' });

      return {
        requireCurrent: (operation: NavigationCommandOperation, nodes: readonly NavigationNodeRef[]) =>
          Effect.suspend(() => {
            const error = check(operation, nodes);

            return error === null ? Effect.void : Effect.fail(error);
          }),
        assertCurrent: (operation: NavigationCommandOperation, nodes: readonly NavigationNodeRef[]) => {
          const error = check(operation, nodes);

          if (error !== null) {
            throw error;
          }
        },
      };
    }),
}) {
  static layer(isCurrent: (ref: NavigationNodeRef) => boolean) {
    return Layer.effect(this, this.make(isCurrent));
  }
}
