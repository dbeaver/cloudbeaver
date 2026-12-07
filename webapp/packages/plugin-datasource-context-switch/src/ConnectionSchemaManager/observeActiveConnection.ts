/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { IConnectionProvider } from '@cloudbeaver/core-connections';
import type { ITab, NavigationTabsService } from '@cloudbeaver/plugin-navigation-tabs';

interface IActiveConnectionObservation {
  getSnapshot: () => unknown;
  subscribe: (listener: () => void) => () => void;
}

export function observeActiveConnection(
  tabs: NavigationTabsService,
  getProvider: () => IConnectionProvider<ITab> | undefined,
): IActiveConnectionObservation {
  function readBinding() {
    const active = tabs.getActiveTabHandlerSnapshot();
    const observation = active ? getProvider()?.observation : undefined;

    return { active, observation, draft: observation ? active?.tab.handlerState : undefined };
  }

  type Binding = ReturnType<typeof readBinding>;
  const sameBinding = (a: Binding, b: Binding) => a.active === b.active && a.observation === b.observation && a.draft === b.draft;
  let snapshot: { binding: Binding; source: unknown } | undefined;

  return {
    getSnapshot() {
      const binding = readBinding();
      const source = binding.active && binding.observation?.getSnapshot(binding.active.tab);

      if (!snapshot || !sameBinding(snapshot.binding, binding) || !Object.is(snapshot.source, source)) {
        snapshot = { binding, source };
      }

      return snapshot;
    },
    subscribe(listener) {
      let subscribed = true;
      let binding = readBinding();

      const watch = (captured: Binding) =>
        captured.active &&
        captured.observation?.subscribe(captured.active.tab, () => {
          if (subscribed && binding === captured && sameBinding(captured, readBinding())) {
            listener();
          }
        });

      let releaseSource = watch(binding);

      const rebind = (next: Binding) => {
        if (subscribed && !sameBinding(binding, next)) {
          releaseSource?.();
          binding = next;
          releaseSource = watch(binding);
          listener();
        }
      };

      const releaseTab = tabs.subscribeActiveTabHandler(() => rebind(readBinding()));
      const releaseRecords = tabs.subscribeTabRecords(() => {
        const next = readBinding();

        if (binding.active === next.active) {
          rebind(next);
        }
      });

      return () => {
        subscribed = false;
        releaseSource?.();
        releaseRecords();
        releaseTab();
      };
    },
  };
}
