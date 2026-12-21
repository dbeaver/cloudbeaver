/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';

import type { IView } from './IView.js';

export type ActiveViewChange = 'primary' | 'members';

function createActiveViewOwner() {
  let primary: IView<any> | null = null;
  const members: IView<any>[] = [];
  const listeners = { primary: new Set<() => void>(), members: new Set<() => void>() };
  let retired = false;

  function notify(change: ActiveViewChange): void {
    for (const listener of listeners[change]) {
      listener();
    }
  }

  function subscribe(change: ActiveViewChange, listener: () => void): () => void {
    if (!retired) {
      listeners[change].add(listener);
    }

    return () => listeners[change].delete(listener);
  }

  function updatePrimary(view: IView<any> | null): void {
    if (!retired && primary !== view) {
      primary = view;
      notify('primary');
    }
  }

  const blur: (view: IView<any>) => void = () => {
    // Keep the last focused view until another view takes focus or it unmounts.
  };

  function addActiveView(view: IView<any>): void {
    if (!retired && !members.includes(view)) {
      members.push(view);
      notify('members');
    }
  }

  function removeActiveVew(view: IView<any>): void {
    if (retired) {
      return;
    }

    const index = members.indexOf(view);

    if (index !== -1) {
      members.splice(index, 1);
      notify('members');
    }

    if (primary === view) {
      updatePrimary(null);
    }
  }

  return {
    retire() {
      retired = true;
      primary = null;
      members.length = 0;
      listeners.primary.clear();
      listeners.members.clear();
    },
    operations: {
      getPrimary: () => primary,
      getMembers: () => members.slice(),
      subscribe,
      setPrimaryView: (view: IView<any>) => updatePrimary(view),
      blur,
      addActiveView,
      removeActiveVew,
    },
  };
}

export class ActiveViewOwner extends Context.Service<ActiveViewOwner, ReturnType<typeof createActiveViewOwner>['operations']>()(
  'cloudbeaver/ActiveViewOwner',
) {
  static readonly layer = Layer.effect(
    this,
    Effect.acquireRelease(Effect.sync(createActiveViewOwner), owner => Effect.sync(owner.retire)).pipe(Effect.map(owner => owner.operations)),
  );

  static readonly unscoped = (): Context.Service.Shape<typeof ActiveViewOwner> => createActiveViewOwner().operations;
}

export function acquireActiveViewOwner(registration: ApplicationRegistration): Context.Service.Shape<typeof ActiveViewOwner> {
  return Context.get(registration.acquire(ActiveViewOwner.layer, Context.empty()), ActiveViewOwner);
}
