/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { AtomRef } from 'effect/reactivity';

import { injectable } from '@cloudbeaver/core-di';
import { Executor, ExecutorInterrupter, type IExecutor } from '@cloudbeaver/core-executor';
import { TabsContainer } from '@cloudbeaver/core-ui';

import { UserProfileOptionsPanelService } from './UserProfileOptionsPanelService.js';

@injectable(() => [UserProfileOptionsPanelService])
export class UserProfileTabsService {
  private readonly selection = AtomRef.make<string | null>(null);
  private revision = 0;
  private retired = false;
  readonly subscribe = (listener: () => void): (() => void) => this.selection.subscribe(listener);
  readonly getSnapshot = (): string | null => this.selection.value;

  get selectedTabId(): string | null {
    return this.selection.value;
  }
  readonly tabContainer: TabsContainer;
  readonly onBeforeTabChange: IExecutor<string>;

  constructor(private readonly userProfileOptionsPanelService: UserProfileOptionsPanelService) {
    this.tabContainer = new TabsContainer('User Profile');
    this.onBeforeTabChange = new Executor();

    this.userProfileOptionsPanelService.onClose.addHandler(this.onClose);
  }

  dispose(): void {
    this.retired = true;
    this.userProfileOptionsPanelService.onClose.removeHandler(this.onClose);
    this.reset();
  }

  reset(): void {
    this.revision++;
    this.selection.set(null);
  }

  private readonly onClose = (data: 'before' | 'after') => {
    if (data === 'after') {
      this.reset();
    }
  };

  async open(tabId?: string): Promise<boolean> {
    if (this.retired) {
      return false;
    }

    const revision = ++this.revision;

    if (!this.userProfileOptionsPanelService.isOpen()) {
      this.selection.set(tabId ?? this.tabContainer.getIdList()[0] ?? null);

      const state = await this.userProfileOptionsPanelService.open();

      if (revision !== this.revision) {
        return false;
      }

      if (!state) {
        this.selection.set(null);
      }

      return state;
    }

    if (tabId !== undefined && tabId !== this.selectedTabId) {
      const contexts = await this.onBeforeTabChange.execute(tabId);

      if (revision !== this.revision) {
        return false;
      }

      if (!ExecutorInterrupter.isInterrupted(contexts)) {
        this.selection.set(tabId);
      }
    }

    return true;
  }
}
