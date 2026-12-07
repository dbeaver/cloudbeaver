/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { activeUserSnapshot } from '@cloudbeaver/core-authentication/Effect/state/activeUserState.js';
import type { ConnectionExecutionContext, ExecutionContextSubscription } from '@cloudbeaver/core-connections';
import type { EffectApplicationOwner } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import type { OptionsPanelService } from '@cloudbeaver/core-ui';
import type { MenuService } from '@cloudbeaver/core-view';
import type { ConnectionSchemaManagerService } from '@cloudbeaver/plugin-datasource-context-switch';

import type { TransactionManagerSettingsService } from './TransactionManagerSettingsService.js';

type MenuObservation = NonNullable<Parameters<MenuService['addCreator']>[0]['observation']>;
type ReadTransaction = (session: EffectSession) => ConnectionExecutionContext | undefined;

export function observeTransactionMenuInputs(
  settings: Pick<TransactionManagerSettingsService, 'disabled' | 'allowCommitModeSwitch' | 'subscribe'>,
  connections: Pick<
    ConnectionSchemaManagerService,
    'activeConnectionObservation' | 'currentConnection' | 'subscribeCurrentConnection' | 'subscribeActiveExecutionContext'
  >,
  panel: Pick<OptionsPanelService, 'getSnapshot' | 'subscribe'>,
  readTransaction: ReadTransaction,
  getApplication: () => EffectApplicationOwner['application'] | undefined,
): MenuObservation {
  const read = () => {
    const session = getApplication()?.current;
    const transaction = session?.active ? readTransaction(session) : undefined;
    const context = transaction?.context;

    return {
      selection: connections.activeConnectionObservation.getSnapshot(),
      disabled: settings.disabled,
      allowSwitch: settings.allowCommitModeSwitch,
      connected: connections.currentConnection?.connected,
      panelActive: panel.getSnapshot().active,
      transaction,
      hasContext: context !== undefined,
      autoCommit: context?.autoCommit,
      executing: transaction?.executing === true,
    };
  };

  let snapshot: ReturnType<typeof read> | undefined;

  return {
    getSnapshot() {
      const next = read();

      if (
        !snapshot ||
        !Object.is(snapshot.selection, next.selection) ||
        snapshot.disabled !== next.disabled ||
        snapshot.allowSwitch !== next.allowSwitch ||
        snapshot.connected !== next.connected ||
        snapshot.panelActive !== next.panelActive ||
        snapshot.transaction !== next.transaction ||
        snapshot.hasContext !== next.hasContext ||
        snapshot.autoCommit !== next.autoCommit ||
        snapshot.executing !== next.executing
      ) {
        snapshot = next;
      }

      return snapshot;
    },
    subscribe(listener) {
      let active = true;
      let queued = false;
      const invalidate = () => {
        if (active && !queued) {
          queued = true;
          queueMicrotask(() => {
            queued = false;

            if (active) {
              listener();
            }
          });
        }
      };

      const application = getApplication();
      const releaseSettings = settings.subscribe(invalidate);
      const releasePanel = panel.subscribe(invalidate);
      let releaseSession: (() => void) | undefined;
      let releaseFallback: (() => void) | undefined;
      const releaseApplication = application?.registry.subscribe(
        application.session,
        result => {
          releaseSession?.();

          const target = result._tag === 'Success' && !result.waiting ? result.value : undefined;
          releaseSession = undefined;

          if (target?.active && application.current === target) {
            releaseFallback?.();
            releaseFallback = undefined;
            const releaseConnection = connections.subscribeCurrentConnection(target, invalidate);
            const releaseTransaction = subscribeActiveTransaction(
              target,
              () => active && target.active && application.current === target,
              connections.subscribeActiveExecutionContext,
              readTransaction,
              invalidate,
            );

            const releaseUser = target.registry.subscribe(activeUserSnapshot, invalidate);
            const releaseRetirement = target.subscribeRetirement(() => {
              releaseSession?.();
              releaseSession = undefined;
              invalidate();
            });

            releaseSession = () => {
              releaseRetirement();
              releaseUser();
              releaseTransaction();
              releaseConnection();
            };
          } else {
            releaseFallback ??= connections.activeConnectionObservation.subscribe(invalidate);
          }

          invalidate();
        },
        { immediate: true },
      );

      if (!application) {
        releaseFallback = connections.activeConnectionObservation.subscribe(invalidate);
      }

      return () => {
        active = false;
        releaseApplication?.();
        releaseSession?.();
        releaseFallback?.();
        releasePanel();
        releaseSettings();
      };
    },
  };
}

function subscribeActiveTransaction(
  session: EffectSession,
  isCurrent: () => boolean,
  subscribeSelection: ExecutionContextSubscription,
  readTransaction: ReadTransaction,
  invalidate: () => void,
): () => void {
  let active = true;
  let selected: ConnectionExecutionContext | undefined;
  let releaseHandle: (() => void) | undefined;
  const refresh = () => {
    if (!active || !isCurrent()) {
      return;
    }

    const next = readTransaction(session);

    if (selected !== next) {
      releaseHandle?.();
      selected = next;
      releaseHandle = undefined;

      if (next) {
        const releaseRow = next.subscribeContext(() => {
          if (selected === next) {
            refresh();
          }
        });

        const releaseExecuting = next.subscribeExecuting(() => {
          if (active && isCurrent() && selected === next && readTransaction(session) === next) {
            invalidate();
          }
        });

        releaseHandle = () => {
          releaseExecuting();
          releaseRow();
        };
      }
    }

    invalidate();
  };

  const releaseSelection = subscribeSelection(session, refresh);
  refresh();

  return () => {
    active = false;
    releaseSelection();
    releaseHandle?.();
  };
}
