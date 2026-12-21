/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Equal } from 'effect';
import { AtomRef } from 'effect/reactivity';
import { createElement } from 'react';

import { activeUserSnapshot } from '@cloudbeaver/core-authentication/Effect/state/activeUserState.js';
import { ConfirmationDialog, importLazyComponent } from '@cloudbeaver/core-blocks';
import {
  cachedConnection,
  captureConnectionAdmission,
  captureConnectionLifetime,
  subscribeConnectionClear,
  subscribeConnectionRemovals,
  type ConnectionsManagerService,
  type IConnectionInfoParams,
} from '@cloudbeaver/core-connections';
import { type CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import type { NotificationService } from '@cloudbeaver/core-events';
import { executorHandlerFilter, ExecutorInterrupter, type IExecutorHandler } from '@cloudbeaver/core-executor';
import type { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { ConnectionConfig } from '@cloudbeaver/core-sdk';
import { FormMode, type OptionsPanelService, type OptionsPanelCloseEventData } from '@cloudbeaver/core-ui';
import type { AuthenticationService } from '@cloudbeaver/plugin-authentication';

import type { ConnectionFormState } from '../ConnectionForm/ConnectionFormState.js';
import type { IConnectionFormState } from '../ConnectionForm/IConnectionFormState.js';
import { getConnectionFormOptionsPart } from '../ConnectionForm/Options/getConnectionFormOptionsPart.js';

const PublicConnectionForm = importLazyComponent(() => import('./PublicConnectionForm.js').then(m => m.PublicConnectionForm));

type CreateConnectionFormState = (config: IConnectionFormState) => ConnectionFormState;

export class PublicConnectionFormService {
  private readonly draft = AtomRef.make<ConnectionFormState | null>(null);
  readonly getSnapshot = (): ConnectionFormState | null => this.draft.value;
  readonly subscribe = (listener: () => void): (() => void) => this.draft.subscribe(listener);

  get formState(): ConnectionFormState | null {
    return this.draft.value;
  }

  private readonly panel = () => createElement(PublicConnectionForm, { publicConnectionFormService: this });
  private readonly formGetter = () => this.panel;
  private readonly login: ReturnType<AuthenticationService['registerLoginHandler']>;
  private readonly pending = new Set<() => void>();
  private opening?: ConnectionFormState;
  private detach?: () => void;
  private retired = false;
  private revision = 0;
  private closing: Promise<void> = Promise.resolve();

  constructor(
    private readonly commonDialogService: CommonDialogService,
    private readonly notificationService: NotificationService,
    private readonly optionsPanelService: OptionsPanelService,
    private readonly createFormState: CreateConnectionFormState,
    private readonly effects: EffectCompatibilityBootstrap,
    private readonly connectionsManagerService: ConnectionsManagerService,
    authenticationService: AuthenticationService,
  ) {
    this.optionsPanelService.closeTask.addHandler(this.closeHandler);

    this.login = authenticationService.registerLoginHandler(
      executorHandlerFilter(
        () => !!this.formState && this.optionsPanelService.isOpen(this.formGetter),
        async (event, context) => {
          const session = this.formState?.access.session;

          if (event === 'before' && session?.active && session.registry.get(activeUserSnapshot).user?.isAnonymous) {
            const confirmed = await this.showUnsavedChangesDialog();

            if (!confirmed) {
              ExecutorInterrupter.interrupt(context);
            }
          }
        },
      ),
    );
  }

  async dispose(): Promise<void> {
    this.retired = true;
    this.optionsPanelService.closeTask.removeHandler(this.closeHandler);
    this.login.release();
    this.resetSession();
    await this.closing;
  }

  async change(projectId: string, config: ConnectionConfig, availableDrivers?: string[]): Promise<void> {
    if (this.retired) {
      return;
    }

    this.clearFormState();
    const revision = this.revision;
    const formState = this.createFormState({
      projectId,
      availableDrivers: availableDrivers ?? [],
      type: 'public',
      requiredNetworkHandlersIds: [],
      connectionId: config.connectionId,
    }).setMode(config.connectionId ? FormMode.Edit : FormMode.Create);

    this.opening = formState;
    const { session } = formState.access;
    const key = config.connectionId ? { projectId, connectionId: config.connectionId } : null;
    const admission = key && captureConnectionAdmission(session, key);
    const current = () => revision === this.revision && !this.retired && formState.current && (!admission || admission.current());
    const detachSession = session.subscribeRetirement(this.resetSession);
    const detachRows = subscribeConnectionRemovals(session, removed => {
      if (revision !== this.revision) {
        return;
      }

      const selected = this.optionsPart?.connectionKey ?? key;

      if (selected && removed(selected)) {
        this.resetSession();
      }
    });

    const detachClear = subscribeConnectionClear(session, () => {
      if (revision === this.revision) {
        this.resetSession();
      }
    });

    this.detach = () => {
      detachClear();
      detachRows();
      detachSession();
    };

    try {
      const optionsPart = getConnectionFormOptionsPart(formState);

      if (config.driverId) {
        await optionsPart.setDriverId(config.driverId);

        if (!current()) {
          return;
        }
      }

      await optionsPart.load();

      if (!current()) {
        return;
      }

      optionsPart.applyDefaults(config);
      this.opening = undefined;
      this.draft.set(Equal.byReferenceUnsafe(formState));

      formState.disposeTask.addHandler(() => {
        if (this.formState === formState) {
          return this.close(true);
        }

        return undefined;
      });
    } finally {
      if (this.opening === formState) {
        this.opening = undefined;

        if (this.revision === revision) {
          this.resetSession();
        }

        await formState.dispose();
      }
    }
  }

  async open(projectId: string, config: ConnectionConfig, availableDrivers?: string[]): Promise<boolean> {
    if (this.retired) {
      return false;
    }

    const session = this.effects.applicationIfInitialized?.current;

    if (!session?.active) {
      return false;
    }

    const scope = config.connectionId
      ? captureConnectionAdmission(session, { projectId, connectionId: config.connectionId })
      : captureConnectionLifetime(session);

    const detach = scope.session.subscribeRetirement(this.resetSession);

    try {
      if (!(await this.optionsPanelService.open(this.formGetter)) || this.retired || !scope.current()) {
        return false;
      }

      await this.change(projectId, config, availableDrivers);

      return scope.current() && this.optionsPanelService.isOpen(this.formGetter) && !!this.formState;
    } finally {
      detach();
    }
  }

  async close(saved?: boolean): Promise<void> {
    if (this.opening) {
      this.resetSession();
      return;
    }

    if (!this.formState) {
      return;
    }

    if (saved) {
      this.clearFormState();
    }

    await this.optionsPanelService.close();
  }

  async save(): Promise<void> {
    const key = this.optionsPart?.connectionKey;

    if (key && this.formState?.current && cachedConnection(this.formState.access.session, key)?.connected) {
      await this.tryReconnect(key);
    }
  }

  private get optionsPart() {
    return this.formState ? getConnectionFormOptionsPart(this.formState) : null;
  }

  private readonly closeHandler: IExecutorHandler<OptionsPanelCloseEventData> = async (data, contexts) => {
    if (!this.optionsPanelService.isOpen(this.formGetter)) {
      return;
    }

    if (data === 'before') {
      const confirmed = await this.showUnsavedChangesDialog();

      if (!confirmed) {
        ExecutorInterrupter.interrupt(contexts);
        return;
      }
    } else {
      this.clearFormState();
    }
  };

  private async showUnsavedChangesDialog(): Promise<boolean> {
    if (
      !this.formState ||
      !this.optionsPanelService.isOpen(this.formGetter) ||
      (this.optionsPart?.connectionKey && !cachedConnection(this.formState.access.session, this.optionsPart.connectionKey))
    ) {
      return true;
    }

    if (!this.formState.isChanged) {
      return true;
    }

    const draft = this.formState;
    const dialog = this.commonDialogService.open(ConfirmationDialog, {
      title: 'ui_discard_changes',
      message: 'ui_discard_changes_message',
      confirmActionText: 'ui_discard',
      cancelActionText: 'ui_keep_editing',
    });

    const dismiss = () => this.commonDialogService.rejectDialog(dialog);
    this.pending.add(dismiss);
    const { status } = await dialog.finally(() => this.pending.delete(dismiss));

    return this.formState === draft && status !== DialogueStateResult.Rejected;
  }

  private async tryReconnect(connectionKey: IConnectionInfoParams) {
    const draft = this.formState;

    if (!draft?.current) {
      return;
    }

    const scope = captureConnectionAdmission(draft.access.session, connectionKey);
    const current = () => draft.current && draft === this.formState && scope.current();
    const dialog = this.commonDialogService.open(ConfirmationDialog, {
      title: 'plugin_connections_connection_edit_reconnect_title',
      message: 'plugin_connections_connection_edit_reconnect_message',
      confirmActionText: 'ui_reconnect',
    });

    const dismiss = () => this.commonDialogService.rejectDialog(dialog);
    this.pending.add(dismiss);
    const { status } = await dialog.finally(() => this.pending.delete(dismiss));

    if (!current() || status === DialogueStateResult.Rejected) {
      return;
    }

    try {
      await this.connectionsManagerService.closeConnectionAsync(connectionKey);

      if (current()) {
        await this.connectionsManagerService.requireConnection(connectionKey);
      }
    } catch (exception: any) {
      if (current()) {
        this.notificationService.logException(exception, 'plugin_connections_connection_edit_reconnect_failed');
      }
    }
  }

  private readonly resetSession = () => {
    this.optionsPanelService.invalidate(this.formGetter);
    this.clearFormState();
  };

  private clearFormState() {
    this.revision++;
    this.detach?.();
    this.detach = undefined;

    for (const dismiss of this.pending) {
      dismiss();
    }

    this.pending.clear();
    const opening = this.opening;
    this.opening = undefined;

    if (opening) {
      this.closing = Promise.all([this.closing, opening.dispose()]).then(() => undefined);
    }

    const draft = this.formState;

    if (draft) {
      this.draft.set(null);
      this.closing = Promise.all([this.closing, draft.dispose()]).then(() => undefined);
    }
  }
}
