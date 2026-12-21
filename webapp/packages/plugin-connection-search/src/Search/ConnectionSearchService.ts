/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Effect, Equal } from 'effect';
import { AtomRef } from 'effect/reactivity';
import { createElement } from 'react';

import { ConfirmationDialog, importLazyComponent } from '@cloudbeaver/core-blocks';
import {
  cachedConnection,
  captureConnectionLifetime,
  createConnectionParam,
  searchDatabases,
  subscribeConnectionClear,
} from '@cloudbeaver/core-connections';
import { type CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import type { NotificationService } from '@cloudbeaver/core-events';
import { ExecutorInterrupter, type IExecutorHandler } from '@cloudbeaver/core-executor';
import type { ProjectInfo } from '@cloudbeaver/core-projects';
import type { AdminConnectionSearchInfo } from '@cloudbeaver/core-sdk';
import type { OptionsPanelService, OptionsPanelCloseEventData } from '@cloudbeaver/core-ui';
import { type ConnectionFormService, ConnectionFormState, getConnectionFormOptionsPart } from '@cloudbeaver/plugin-connections';

const SearchDatabase = importLazyComponent(() => import('./SearchDatabase.js').then(module => module.SearchDatabase));

interface SearchSnapshot {
  readonly hosts: string;
  readonly databases: AdminConnectionSearchInfo[];
  readonly disabled: boolean;
  readonly formState: ConnectionFormState | null;
}

const initialSearch: SearchSnapshot = { hosts: 'localhost', databases: [], disabled: false, formState: null };

export class ConnectionSearchService {
  private readonly state = AtomRef.make(initialSearch);
  readonly getSnapshot = (): SearchSnapshot => this.state.value;
  readonly subscribe = (listener: () => void): (() => void) => this.state.subscribe(listener);

  private get formState() {
    return this.state.value.formState;
  }

  private readonly searchPanel = () => createElement(SearchDatabase, { connectionSearchService: this });
  private readonly formGetter = () => this.searchPanel;
  private readonly pending = new Set<() => void>();
  private detach?: () => void;
  private scope?: ReturnType<typeof captureConnectionLifetime>;
  private searchController?: AbortController;
  private retired = false;
  private revision = 0;
  private closing: Promise<void> = Promise.resolve();

  constructor(
    private readonly notificationService: NotificationService,
    private readonly optionsPanelService: OptionsPanelService,
    private readonly connectionFormService: ConnectionFormService,
    private readonly commonDialogService: CommonDialogService,
    private readonly readCreationProjects: () => readonly ProjectInfo[],
  ) {
    this.optionsPanelService.closeTask.addHandler(this.closeHandler);

    this.search = this.search.bind(this);
    this.change = this.change.bind(this);
    this.select = this.select.bind(this);
  }
  async dispose(): Promise<void> {
    this.retired = true;
    this.optionsPanelService.closeTask.removeHandler(this.closeHandler);
    this.resetSession();
    await this.closing;
  }

  async open(): Promise<void> {
    if (this.retired || this.detach) {
      return;
    }

    const session = this.connectionFormService.inputs.effects.applicationIfInitialized?.current;

    if (!session?.active) {
      return;
    }

    const scope = captureConnectionLifetime(session);
    const retired = session.subscribeRetirement(this.resetSession);
    const cleared = subscribeConnectionClear(session, this.resetSession);
    const detach = () => {
      retired();
      cleared();
    };

    this.scope = scope;
    this.detach = detach;

    try {
      await this.optionsPanelService.open(this.formGetter, () => {
        if (this.retired || !scope.current() || this.detach !== detach) {
          this.optionsPanelService.invalidate(this.formGetter);
        }
      });
    } finally {
      if (this.detach === detach && !this.optionsPanelService.isOpen(this.formGetter)) {
        this.close();
      }
    }
  }

  hasCreationProjects(): boolean {
    return this.readCreationProjects().length > 0;
  }

  close(): void {
    this.revision++;
    this.scope = undefined;
    this.searchController?.abort();
    this.searchController = undefined;
    this.detach?.();
    this.detach = undefined;

    for (const dismiss of this.pending) {
      dismiss();
    }

    this.pending.clear();
    this.clearFormState();
    this.state.set(initialSearch);
  }

  private readonly resetSession = () => {
    this.optionsPanelService.invalidate(this.formGetter);
    this.close();
  };

  async load(): Promise<void> {
    if (this.state.value.databases.length === 0) {
      await this.search();
    }
  }

  async search(): Promise<void> {
    const snapshot = this.state.value;
    const scope = this.scope;

    if (this.retired || !scope?.current() || snapshot.disabled || !snapshot.hosts.trim()) {
      return;
    }

    const revision = this.revision;
    const controller = new AbortController();
    this.searchController = controller;
    const current = () => revision === this.revision && scope.current();
    this.state.set({ ...snapshot, disabled: true });

    try {
      const hosts = snapshot.hosts
        .trim()
        .replace(/[\s,|+-]+/gm, ' ')
        .split(/[\s,|+-]/);

      const databases = await Effect.runPromise(searchDatabases(scope.session, hosts, current), { signal: controller.signal });

      if (current()) {
        this.state.set({ ...this.state.value, databases });
      }
    } catch (exception) {
      if (current()) {
        this.notificationService.logException(exception instanceof Error ? exception : new Error(String(exception)), 'Databases search failed');
      }
    } finally {
      if (revision === this.revision) {
        this.searchController = undefined;
        this.state.set({ ...this.state.value, disabled: false });
      }
    }
  }

  private readonly closeHandler: IExecutorHandler<OptionsPanelCloseEventData> = async (data, contexts) => {
    if (!this.optionsPanelService.isOpen(this.formGetter)) {
      return;
    }

    if (data === 'before') {
      const isDialogClosed = await this.showUnsavedChangesDialog();

      if (!isDialogClosed) {
        ExecutorInterrupter.interrupt(contexts);
        return;
      }
    } else {
      this.close();
    }
  };

  private get optionsPart() {
    return this.formState ? getConnectionFormOptionsPart(this.formState) : null;
  }

  private async showUnsavedChangesDialog(): Promise<boolean> {
    if (
      !this.formState ||
      !this.optionsPanelService.isOpen(this.formGetter) ||
      (this.optionsPart?.state.connectionId &&
        this.formState.state.projectId !== null &&
        !cachedConnection(this.formState.access.session, createConnectionParam(this.formState.state.projectId, this.optionsPart.state.connectionId)))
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

  change(hosts: string): void {
    if (this.detach && !this.retired && !this.state.value.disabled) {
      this.state.set({ ...this.state.value, hosts });
    }
  }

  saveConnection(): void {
    this.goBack();
  }

  goBack(): void {
    this.clearFormState();
  }

  async select(database: AdminConnectionSearchInfo): Promise<void> {
    const scope = this.scope;

    if (this.retired || !scope?.current() || !this.state.value.databases.includes(database)) {
      return;
    }

    const projects = this.readCreationProjects();

    if (projects.length === 0) {
      this.notificationService.logError({ title: 'core_projects_no_default_project' });
      return;
    }

    this.clearFormState();
    const draft = new ConnectionFormState(this.connectionFormService, {
      projectId: projects[0]!.id,
      availableDrivers: database.possibleDrivers,
      type: 'public',
      requiredNetworkHandlersIds: [],
      connectionId: undefined,
    });

    const current = () => this.formState === draft && draft.current && scope.current();
    const part = getConnectionFormOptionsPart(draft);
    draft.disposeTask.addHandler(() => {
      if (this.formState === draft) {
        this.state.set({ ...this.state.value, formState: null });
      }
    });

    this.state.set({ ...this.state.value, formState: Equal.byReferenceUnsafe(draft) });
    await part.load();

    if (!current()) {
      return;
    }

    await part.setDriverId(database.defaultDriver);

    if (!current()) {
      return;
    }

    part.applyDefaults({ host: database.host, port: String(database.port), driverId: database.defaultDriver });
  }

  private clearFormState() {
    const draft = this.formState;

    if (draft) {
      this.state.set({ ...this.state.value, formState: null });

      this.closing = Promise.all([this.closing, draft.dispose()]).then(() => undefined);
    }
  }
}
