/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { createAtom } from 'mobx';

import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';

import { type ActiveViewChange, ActiveViewOwner } from './ActiveViewOwner.js';
import type { IActiveView } from './IActiveView.js';

export interface IActiveViewReader {
  readonly activeViews: IActiveView<any>[];
}

export function createActiveViewObservation(owner: Context.Service.Shape<typeof ActiveViewOwner>): IActiveViewReader & {
  readonly primaryView: IActiveView<any> | null;
} {
  const primaryObservation = observeViewChange(owner, 'primary');
  const membersObservation = observeViewChange(owner, 'members');
  const readPrimary = () => {
    primaryObservation.reportObserved();
    return owner.getPrimary();
  };

  return {
    get primaryView() {
      return readPrimary()?.getView() || null;
    },
    get activeViews() {
      membersObservation.reportObserved();

      return owner
        .getMembers()
        .sort((viewA, viewB) => {
          if (viewA === readPrimary()) {
            return -1;
          }

          if (viewB === readPrimary()) {
            return 1;
          }

          return 0;
        })
        .map(view => view.getView())
        .filter<IActiveView<any>>((view): view is IActiveView<any> => view !== null);
    },
  };
}

class ActiveViewObservation extends Context.Service<ActiveViewObservation, ReturnType<typeof createActiveViewObservation>>()(
  'cloudbeaver/ActiveViewObservation',
) {
  static readonly layer = Layer.effect(this, Effect.map(ActiveViewOwner, createActiveViewObservation)).pipe(Layer.provide(ActiveViewOwner.layer));
}

export function acquireActiveViewObservation(registration: ApplicationRegistration): Context.Service.Shape<typeof ActiveViewObservation> {
  return Context.get(registration.acquire(ActiveViewObservation.layer, Context.empty()), ActiveViewObservation);
}

function observeViewChange(owner: Pick<Context.Service.Shape<typeof ActiveViewOwner>, 'subscribe'>, change: ActiveViewChange) {
  let unsubscribe: (() => void) | undefined;
  const observation = createAtom(
    `ViewService.${change}`,
    () => {
      unsubscribe = owner.subscribe(change, () => observation.reportChanged());
    },
    () => {
      unsubscribe?.();
      unsubscribe = undefined;
    },
  );

  return observation;
}
