/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import type { IAction, IViewActionMembership } from '@cloudbeaver/core-view';

function createViewActions() {
  const actions: IAction[] = [];
  let retired = false;

  const membership: IViewActionMembership = {
    actions,
    append(...entries) {
      if (!retired) {
        actions.push(...entries);
      }
    },
  };

  return {
    membership,
    retire() {
      retired = true;
      actions.length = 0;
    },
  };
}

class DataViewerViewActions extends Context.Service<DataViewerViewActions, IViewActionMembership>()('cloudbeaver/DataViewerViewActions') {
  static readonly layer = Layer.effect(
    this,
    Effect.acquireRelease(Effect.sync(createViewActions), owner => Effect.sync(owner.retire)).pipe(Effect.map(owner => owner.membership)),
  );
}

export function acquireDataViewerViewActions(registration: ApplicationRegistration): IViewActionMembership {
  return Context.get(registration.acquire(DataViewerViewActions.layer, Context.empty()), DataViewerViewActions);
}
