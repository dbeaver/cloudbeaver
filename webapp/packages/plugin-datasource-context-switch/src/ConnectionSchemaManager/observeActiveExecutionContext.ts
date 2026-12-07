/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ExecutionContextSubscription, IExecutionContextProvider } from '@cloudbeaver/core-connections';
import type { ITab, NavigationTabsService } from '@cloudbeaver/plugin-navigation-tabs';

export function observeActiveExecutionContext(
  tabs: NavigationTabsService,
  getProvider: () => IExecutionContextProvider<ITab> | undefined,
): ExecutionContextSubscription {
  const readBinding = () => {
    const active = tabs.getActiveTabHandlerSnapshot();
    const observation = active ? getProvider()?.observation : undefined;

    return { active, observation, draft: active?.tab.handlerState };
  };

  type Binding = ReturnType<typeof readBinding>;
  const sameBinding = (a: Binding, b: Binding) => a.active === b.active && a.observation === b.observation && a.draft === b.draft;

  return (session, listener) => {
    if (!session.active) {
      return () => {};
    }

    let subscribed = true;
    let binding = readBinding();
    const watch = (captured: Binding) =>
      captured.active &&
      captured.observation?.(captured.active.tab)(session, () => {
        if (subscribed && session.active && binding === captured && sameBinding(captured, readBinding())) {
          listener();
        }
      });

    let releaseProvider = watch(binding);
    const refresh = () => {
      if (!subscribed || !session.active) {
        return;
      }

      const next = readBinding();

      if (!sameBinding(binding, next)) {
        releaseProvider?.();
        binding = next;
        releaseProvider = watch(binding);
      }

      listener();
    };

    const releaseTab = tabs.subscribeActiveTabHandler(refresh);
    const releaseRecords = tabs.subscribeTabRecords(refresh);
    const release = () => {
      if (subscribed) {
        subscribed = false;
        releaseProvider?.();
        releaseRecords();
        releaseTab();
      }
    };

    const releaseRetirement = session.subscribeRetirement(() => {
      release();
      listener();
    });

    return () => {
      releaseRetirement();
      release();
    };
  };
}
