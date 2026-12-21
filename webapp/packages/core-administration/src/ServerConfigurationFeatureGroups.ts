/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';

export interface IServerConfigurationFeatureGroupSource {
  readonly getGroup: (featureId: string) => string | undefined;
  readonly getRevision: () => number;
  readonly subscribe: (listener: () => void) => () => void;
}

const make = Effect.gen(function* makeServerConfigurationFeatureGroups() {
  const groups = new Map<string, string>();
  const listeners = new Set<() => void>();
  let active = true;
  let revision = 0;

  function publish(): void {
    revision++;

    for (const listener of [...listeners]) {
      if (listeners.has(listener)) {
        listener();
      }
    }
  }

  function clear(): void {
    if (groups.size > 0) {
      groups.clear();
      publish();
    }
  }

  yield* Effect.addFinalizer(() =>
    Effect.sync(() => {
      active = false;

      try {
        clear();
      } finally {
        listeners.clear();
      }
    }),
  );

  const entries: ReadonlyMap<string, string> = groups;
  const source: IServerConfigurationFeatureGroupSource = {
    getGroup: featureId => groups.get(featureId),
    getRevision: () => revision,
    subscribe(listener) {
      if (!active) {
        return () => {};
      }

      const subscription = () => listener();
      listeners.add(subscription);

      return () => {
        listeners.delete(subscription);
      };
    },
  };

  return {
    entries,
    source,
    set(featureId: string, groupId: string): void {
      if (!active || (groups.has(featureId) && groups.get(featureId) === groupId)) {
        return;
      }

      groups.set(featureId, groupId);
      publish();
    },
    delete(featureId: string): boolean {
      if (!active || !groups.delete(featureId)) {
        return false;
      }

      publish();

      return true;
    },
    clear(): void {
      if (active) {
        clear();
      }
    },
  };
});

export class ServerConfigurationFeatureGroups extends Context.Service<ServerConfigurationFeatureGroups>()(
  'cloudbeaver/ServerConfigurationFeatureGroups',
  { make },
) {
  static readonly layer = Layer.effect(this, this.make);
}

export function acquireServerConfigurationFeatureGroupSource(registration: ApplicationRegistration): IServerConfigurationFeatureGroupSource {
  return Context.get(registration.acquire(ServerConfigurationFeatureGroups.layer, Context.empty()), ServerConfigurationFeatureGroups).source;
}
