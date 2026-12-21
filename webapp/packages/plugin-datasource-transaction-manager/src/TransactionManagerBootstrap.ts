/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ConfirmationDialog, importLazyComponent } from '@cloudbeaver/core-blocks';
import {
  ConnectionExecutionContext,
  ConnectionExecutionContexts,
  ConnectionExecutionContextService,
  ConnectionInfoResource,
  ConnectionsManagerService,
  createConnectionParam,
  type IConnectionExecutionContextUpdateTaskInfo,
  type IConnectionExecutorData,
  isConnectionInfoParamEqual,
  registerConnectionDisconnectHandler,
} from '@cloudbeaver/core-connections';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';
import { ExecutorInterrupter, type IExecutionContextProvider } from '@cloudbeaver/core-executor';
import { LocalizationService } from '@cloudbeaver/core-localization';
import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { OptionsPanelService } from '@cloudbeaver/core-ui';
import { isNotNullDefined } from '@dbeaver/js-helpers';
import { ActionService, MenuCustomItem, menuItemsPlaceAfter, MenuService } from '@cloudbeaver/core-view';
import { ConnectionSchemaManagerService } from '@cloudbeaver/plugin-datasource-context-switch';
import { MENU_APP_ACTIONS } from '@cloudbeaver/plugin-top-app-bar';
import { MENU_TOOLS } from '@cloudbeaver/plugin-tools-panel';

import { ACTION_DATASOURCE_TRANSACTION_COMMIT } from './actions/ACTION_DATASOURCE_TRANSACTION_COMMIT.js';
import { ACTION_DATASOURCE_TRANSACTION_COMMIT_MODE_TOGGLE } from './actions/ACTION_DATASOURCE_TRANSACTION_COMMIT_MODE_TOGGLE.js';
import { ACTION_DATASOURCE_TRANSACTION_ROLLBACK } from './actions/ACTION_DATASOURCE_TRANSACTION_ROLLBACK.js';
import { observeTransactionMenuInputs } from './observeTransactionMenuInputs.js';
import { sessionTransactionCounts } from './TransactionLog/SessionTransactionCounts.js';
import { TransactionManagerSettingsService } from './TransactionManagerSettingsService.js';

const TransactionLogDialog = importLazyComponent(() =>
  import('./TransactionLog/TransactionLogDialog.js').then(module => module.TransactionLogDialog),
);

@injectable(() => [
  MenuService,
  ActionService,
  ConnectionSchemaManagerService,
  ConnectionExecutionContextService,
  ConnectionExecutionContexts,
  ConnectionInfoResource,
  ConnectionsManagerService,
  OptionsPanelService,
  NotificationService,
  CommonDialogService,
  LocalizationService,
  TransactionManagerSettingsService,
  EffectCompatibilityBootstrap,
])
export class TransactionManagerBootstrap extends Bootstrap {
  constructor(
    private readonly menuService: MenuService,
    private readonly actionService: ActionService,
    private readonly connectionSchemaManagerService: ConnectionSchemaManagerService,
    private readonly connectionExecutionContextService: ConnectionExecutionContextService,
    private readonly connectionExecutionContexts: ConnectionExecutionContexts,
    private readonly connectionInfoResource: ConnectionInfoResource,
    private readonly connectionsManagerService: ConnectionsManagerService,
    private readonly optionsPanelService: OptionsPanelService,
    private readonly notificationService: NotificationService,
    private readonly commonDialogService: CommonDialogService,
    private readonly localizationService: LocalizationService,
    private readonly transactionManagerSettingsService: TransactionManagerSettingsService,
    private readonly effects: EffectCompatibilityBootstrap,
  ) {
    super();
  }

  override register(): void {
    this.registerWithApplicationRegistration();
  }

  registerWithApplicationRegistration(registration?: ApplicationRegistration): void {
    const { onDisconnect } = this.connectionsManagerService;
    const handler = this.disconnectHandler.bind(this);

    if (registration) {
      registerConnectionDisconnectHandler(registration, onDisconnect, handler);
    } else {
      onDisconnect.addHandler(handler);
    }

    const readTransaction = (session: EffectSession) =>
      session.active && this.connectionExecutionContexts.current === session ? this.getContextTransaction() : undefined;

    const TransactionInfoAction = importLazyComponent(() =>
      import('./TransactionLog/TransactionInfoAction.js').then(module =>
        module.bindTransactionInfoAction({
          read: readTransaction,
          subscribe: this.connectionSchemaManagerService.subscribeActiveExecutionContext,
        }),
      ),
    );

    const TRANSACTION_INFO_ITEM = new MenuCustomItem(
      {
        id: 'transaction-info',
        getComponent: () => TransactionInfoAction,
      },
      {
        onSelect: async () => {
          const transaction = this.getContextTransaction();

          if (transaction) {
            await this.commonDialogService.open(TransactionLogDialog, {
              transaction,
              onCommit: () => this.commit(transaction),
              onRollback: () => this.rollback(transaction),
            });
          }
        },
      },
    );

    this.menuService.addCreator({
      menus: [MENU_APP_ACTIONS],
      observation: observeTransactionMenuInputs(
        this.transactionManagerSettingsService,
        this.connectionSchemaManagerService,
        this.optionsPanelService,
        readTransaction,
        () => this.effects.applicationIfInitialized,
      ),
      isApplicable: () => {
        const transaction = this.getContextTransaction();

        return (
          !this.transactionManagerSettingsService.disabled &&
          !this.optionsPanelService.active &&
          this.connectionSchemaManagerService.currentConnection?.connected === true &&
          !!transaction?.context &&
          isNotNullDefined(transaction.autoCommit)
        );
      },
      getItems: (_, items) => {
        const transaction = this.getContextTransaction();

        const result = [
          ...items,
          ACTION_DATASOURCE_TRANSACTION_COMMIT,
          ACTION_DATASOURCE_TRANSACTION_ROLLBACK,
          ACTION_DATASOURCE_TRANSACTION_COMMIT_MODE_TOGGLE,
        ];

        if (transaction && transaction.autoCommit === false) {
          result.push(TRANSACTION_INFO_ITEM);
        }

        return result;
      },
      orderItems: (context, items) => {
        menuItemsPlaceAfter(
          items,
          [
            ACTION_DATASOURCE_TRANSACTION_COMMIT,
            ACTION_DATASOURCE_TRANSACTION_ROLLBACK,
            ACTION_DATASOURCE_TRANSACTION_COMMIT_MODE_TOGGLE,
            TRANSACTION_INFO_ITEM,
          ],
          MENU_TOOLS,
        );

        return items;
      },
    });

    this.actionService.addHandler({
      id: 'commit-mode-base',
      actions: [ACTION_DATASOURCE_TRANSACTION_COMMIT, ACTION_DATASOURCE_TRANSACTION_ROLLBACK, ACTION_DATASOURCE_TRANSACTION_COMMIT_MODE_TOGGLE],
      isLabelVisible: (_, action) => action === ACTION_DATASOURCE_TRANSACTION_COMMIT || action === ACTION_DATASOURCE_TRANSACTION_ROLLBACK,
      getActionInfo: (_, action) => {
        const transaction = this.getContextTransaction();

        if (!transaction) {
          return action.info;
        }

        if (action === ACTION_DATASOURCE_TRANSACTION_COMMIT_MODE_TOGGLE) {
          const auto = transaction.autoCommit;
          const icon = `/icons/commit_mode_${auto ? 'auto' : 'manual'}_m.svg`;
          const label = `plugin_datasource_transaction_manager_commit_mode_switch_to_${auto ? 'manual' : 'auto'}`;

          return { ...action.info, icon, label: '', tooltip: label };
        }

        return action.info;
      },
      isDisabled: () => {
        const transaction = this.getContextTransaction();
        return transaction?.executing === true;
      },
      isHidden: (_, action) => {
        const transaction = this.getContextTransaction();

        if (!transaction) {
          return true;
        }

        if (action === ACTION_DATASOURCE_TRANSACTION_COMMIT_MODE_TOGGLE) {
          return !this.transactionManagerSettingsService.allowCommitModeSwitch;
        }

        if (action === ACTION_DATASOURCE_TRANSACTION_COMMIT || action === ACTION_DATASOURCE_TRANSACTION_ROLLBACK) {
          return transaction.autoCommit === true;
        }

        return false;
      },
      handler: async (_, action) => {
        const transaction = this.getContextTransaction();

        if (!transaction) {
          return;
        }

        switch (action) {
          case ACTION_DATASOURCE_TRANSACTION_COMMIT: {
            await this.commit(transaction);
            break;
          }
          case ACTION_DATASOURCE_TRANSACTION_ROLLBACK: {
            await this.rollback(transaction);
            break;
          }
          case ACTION_DATASOURCE_TRANSACTION_COMMIT_MODE_TOGGLE:
            try {
              await transaction.setAutoCommit(!transaction.autoCommit);
              await this.connectionExecutionContexts.refresh();

              if (transaction.autoCommit === true) {
                const session = this.connectionExecutionContexts.current;
                session?.registry.get(sessionTransactionCounts)?.bind(transaction)?.invalidate();
              }
            } catch (exception: any) {
              this.notificationService.logException(exception, 'plugin_datasource_transaction_manager_commit_mode_fail');
            }

            break;
        }
      },
    });
  }

  private showTransactionResult(transaction: ConnectionExecutionContext, info: IConnectionExecutionContextUpdateTaskInfo) {
    if (!transaction.context) {
      return;
    }

    const connectionParam = createConnectionParam(transaction.context.projectId, transaction.context.connectionId);
    const connection = this.connectionInfoResource.get(connectionParam);
    const message = typeof info.result === 'string' ? info.result : '';

    this.notificationService.logInfo({ title: connection?.name ?? info.name ?? '', message });
  }

  private getContextTransaction() {
    const context = this.connectionSchemaManagerService.activeExecutionContext;

    if (!context) {
      return;
    }

    return this.connectionExecutionContextService.get(context.id);
  }

  private async disconnectHandler(
    data: IConnectionExecutorData,
    contexts: IExecutionContextProvider<IConnectionExecutorData>,
    isAttached: () => boolean = () => true,
  ): Promise<void> {
    if (data.state === 'before') {
      const interruptIfDetached = () => {
        if (isAttached()) {
          return false;
        }

        ExecutorInterrupter.interrupt(contexts);

        return true;
      };

      if (interruptIfDetached()) {
        return;
      }

      for (const connectionKey of data.connections) {
        const context = this.connectionExecutionContexts.values.find(connection => isConnectionInfoParamEqual(connection, connectionKey));

        if (context) {
          const transaction = this.connectionExecutionContextService.get(context.id);

          if (transaction?.autoCommit === false) {
            const session = this.connectionExecutionContexts.current;
            const binding = session?.registry.get(sessionTransactionCounts)?.bind(transaction);

            if (!binding) {
              throw new Error('The transaction count context is no longer admitted');
            }

            const count = await binding.read();

            if (interruptIfDetached()) {
              return;
            }

            if (count === 0) {
              return;
            }

            const connectionData = this.connectionInfoResource.get(connectionKey);

            const { status, result } = await this.commonDialogService.open(ConfirmationDialog, {
              title: `${this.localizationService.translate('plugin_datasource_transaction_manager_commit')} (${connectionData?.name ?? context.id})`,
              message: 'plugin_datasource_transaction_manager_commit_confirmation_message',
              confirmActionText: 'plugin_datasource_transaction_manager_commit',
              showExtraAction: true,
            });

            if (interruptIfDetached()) {
              return;
            }

            if (status === DialogueStateResult.Resolved) {
              await this.commit(transaction, () => ExecutorInterrupter.interrupt(contexts));

              if (interruptIfDetached()) {
                return;
              }
            } else if (!result?.isExtraAction) {
              ExecutorInterrupter.interrupt(contexts);
            }
          }
        }
      }
    }
  }

  private async rollback(transaction: ConnectionExecutionContext) {
    try {
      const result = await transaction.rollback();
      this.showTransactionResult(transaction, result);
    } catch (exception: any) {
      this.notificationService.logException(exception, 'plugin_datasource_transaction_manager_rollback_fail');
    }
  }

  private async commit(transaction: ConnectionExecutionContext, onError?: (exception: any) => void) {
    try {
      const result = await transaction.commit();
      this.showTransactionResult(transaction, result);
    } catch (exception: any) {
      this.notificationService.logException(exception, 'plugin_datasource_transaction_manager_commit_fail');
      onError?.(exception);
    }
  }
}
