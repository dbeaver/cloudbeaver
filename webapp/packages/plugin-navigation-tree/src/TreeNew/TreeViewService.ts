/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { injectable } from '@cloudbeaver/core-di';
import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { ACTION_COLLAPSE_ALL, AppView } from '@cloudbeaver/core-view';

@injectable()
export class TreeViewService extends AppView {
  constructor() {
    super();
    this.registerAction(ACTION_COLLAPSE_ALL);
  }
}

function createTreeView() {
  const actions = [ACTION_COLLAPSE_ALL];
  let retired = false;

  const view: TreeViewService = {
    parent: null,
    actions,
    registerAction(...entries) {
      if (!retired) {
        actions.push(...entries);
      }

      return this;
    },
    getView: () => ({ context: null, extensions: [] }),
  };

  return {
    view,
    retire() {
      retired = true;
      actions.length = 0;
    },
  };
}

class TreeViewMembership extends Context.Service<TreeViewMembership, TreeViewService>()('cloudbeaver/TreeViewMembership') {
  static readonly layer = Layer.effect(
    this,
    Effect.acquireRelease(Effect.sync(createTreeView), owner => Effect.sync(owner.retire)).pipe(Effect.map(owner => owner.view)),
  );
}

export function acquireTreeView(registration: ApplicationRegistration): TreeViewService {
  return Context.get(registration.acquire(TreeViewMembership.layer, Context.empty()), TreeViewMembership);
}
