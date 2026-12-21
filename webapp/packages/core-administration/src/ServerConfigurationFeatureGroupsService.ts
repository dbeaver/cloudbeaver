/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { Context } from 'effect';
import { createAtom, makeObservable, observable } from 'mobx';

import { injectable } from '@cloudbeaver/core-di';

import type { ServerConfigurationFeatureGroups } from './ServerConfigurationFeatureGroups.js';

@injectable(() => [])
export class ServerConfigurationFeatureGroupsService {
  readonly featureGroups: Map<string, string>;

  constructor(owner?: Context.Service.Shape<typeof ServerConfigurationFeatureGroups>) {
    this.featureGroups = owner ? observeFeatureGroups(owner) : new Map();

    if (owner) {
      return;
    }

    makeObservable(this, {
      featureGroups: observable.shallow,
    });
  }

  assignFeaturesToGroup(groupId: string, featureIds: readonly string[]): void {
    for (const featureId of featureIds) {
      this.featureGroups.set(featureId, groupId);
    }
  }
}

function observeFeatureGroups(owner: Context.Service.Shape<typeof ServerConfigurationFeatureGroups>): Map<string, string> {
  const observation = createAtom('Server configuration feature groups');
  owner.source.subscribe(() => observation.reportChanged());

  const read = () => {
    observation.reportObserved();
    return owner.entries;
  };

  const view: Map<string, string> = {
    [Symbol.toStringTag]: 'Map',
    get size() {
      return read().size;
    },
    get: featureId => read().get(featureId),
    has: featureId => read().has(featureId),
    keys: () => read().keys(),
    values: () => read().values(),
    entries: () => read().entries(),
    [Symbol.iterator]: () => read()[Symbol.iterator](),
    forEach: (callback, thisArg) => read().forEach((groupId, featureId) => callback.call(thisArg, groupId, featureId, view)),
    set(featureId, groupId) {
      owner.set(featureId, groupId);
      return view;
    },
    delete: owner.delete,
    clear: owner.clear,
  };

  return view;
}
