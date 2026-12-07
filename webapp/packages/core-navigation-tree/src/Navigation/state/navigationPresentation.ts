/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Atom } from 'effect/reactivity';

import { navigationBindings } from './navigationBindings.js';

export const navigationListings = Atom.map(navigationBindings, bindings => bindings?.listings);

export const navigationEntitiesByUri = Atom.make(get => {
  const state = get(navigationBindings)?.state;

  return state ? get(state.entitiesByUri) : null;
});

export const navigationEntityByUri = Atom.family((uri: string) =>
  Atom.make(get => {
    const state = get(navigationBindings)?.state;

    return state ? get(state.entityByUri(uri)) : null;
  }),
);

export const navigationNodeWaiting = Atom.family((uri: string) =>
  Atom.make(get => {
    const state = get(navigationBindings)?.state;

    return state ? get(state.nodeWaiting(uri)) : false;
  }),
);
