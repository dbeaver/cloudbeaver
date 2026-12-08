/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Fiber, Layer } from 'effect';

import {
  activateAdministrationItem,
  canActivateAdministrationItem,
  canDeactivateAdministrationItem,
  deactivateAdministrationItem,
  getAdministrationSubItem,
  type AdministrationActivationData,
  type AdministrationVetoData,
} from './administrationCallbacks.js';
import { AdministrationRegistry } from './AdministrationRegistry.js';
import type { IAdministrationItemRoute } from './IAdministrationItemRoute.js';

export class AdministrationActivation extends Context.Service<AdministrationActivation>()('cloudbeaver/AdministrationActivation', {
  make: Effect.gen(function* makeAdministrationActivation() {
    const registry = yield* AdministrationRegistry;
    const scope = yield* Effect.scope;
    const selection = { getActiveItems: registry.getActiveItems, getItem: registry.getItem, getItemSub: getAdministrationSubItem };
    const listeners = new Set<() => void>();
    const activity = { activating: false, deactivating: false };
    let active = true;

    function notify() {
      for (const listener of [...listeners]) {
        if (listeners.has(listener)) {
          listener();
        }
      }
    }

    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        active = false;
        const changed = activity.activating || activity.deactivating;
        activity.activating = false;
        activity.deactivating = false;

        try {
          if (changed) {
            notify();
          }
        } finally {
          listeners.clear();
        }
      }),
    );

    function run<A>(operation: (isCurrent: () => boolean) => Promise<A>, isRouteActive: () => boolean) {
      const admitted = () => active && isRouteActive();

      return Effect.suspend(() => {
        if (!admitted()) {
          return Effect.interrupt;
        }

        const work = Effect.tryPromise({
          try: signal => operation(() => !signal.aborted && admitted()),
          catch: cause => cause,
        });

        return Effect.forkIn(work, scope, { startImmediately: true }).pipe(
          Effect.flatMap(fiber => Fiber.join(fiber).pipe(Effect.onInterrupt(() => Fiber.interrupt(fiber)))),
        );
      });
    }

    return {
      activate: (data: AdministrationActivationData, isRouteActive: () => boolean) =>
        run(isCurrent => activateAdministrationItem(selection, data, isCurrent), isRouteActive),
      deactivate: (data: AdministrationActivationData, isRouteActive: () => boolean) =>
        run(isCurrent => deactivateAdministrationItem(selection, data, isCurrent), isRouteActive),
      canActivate: (data: AdministrationVetoData, isRouteActive: () => boolean) =>
        run(isCurrent => canActivateAdministrationItem(selection, data, isCurrent), isRouteActive),
      canDeactivate: (data: AdministrationVetoData, toScreen: IAdministrationItemRoute | null, isRouteActive: () => boolean) =>
        run(isCurrent => canDeactivateAdministrationItem(selection, data, toScreen, isCurrent), isRouteActive),
      getActivity: (direction: keyof typeof activity) => activity[direction],
      setActivity: (direction: keyof typeof activity, value: boolean) => {
        if (active && activity[direction] !== value) {
          activity[direction] = value;
          notify();
        }
      },
      subscribe: (listener: () => void) => {
        if (active) {
          listeners.add(listener);
        }
      },
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
