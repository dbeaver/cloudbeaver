/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Equal } from 'effect';
import { AtomRef } from 'effect/reactivity';

import { ConfirmationDialog } from '@cloudbeaver/core-blocks';
import { type CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { ExecutorInterrupter, type IExecutorHandler } from '@cloudbeaver/core-executor';
import type { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { OptionsPanelService, OptionsPanelCloseEventData } from '@cloudbeaver/core-ui';

export class AdministrationCreationPanel<T extends { readonly isChanged: boolean; dispose(): Promise<void> }> {
  private readonly draft = AtomRef.make<T | null>(null);
  private readonly confirmations = new Set<() => void>();
  private detach?: () => void;
  private retired = false;
  private closing: Promise<void> = Promise.resolve();

  constructor(
    private readonly optionsPanelService: OptionsPanelService,
    private readonly commonDialogService: CommonDialogService,
    private readonly effects: EffectCompatibilityBootstrap,
    private readonly panel: () => React.FC,
    private readonly createDraft: () => T,
  ) {
    optionsPanelService.closeTask.addHandler(this.closeHandler);
  }

  readonly subscribe = (listener: () => void): (() => void) => this.draft.subscribe(listener);
  readonly getSnapshot = (): T | null => this.draft.value;

  get formState(): T | null {
    return this.draft.value;
  }

  readonly cancelCreate = async (): Promise<void> => {
    if (this.optionsPanelService.isOpen(this.panel)) {
      await this.optionsPanelService.close();
    }
  };

  readonly create = async (): Promise<void> => {
    const session = this.effects.applicationIfInitialized?.current;

    if (this.retired || !session?.active || this.optionsPanelService.isOpen(this.panel)) {
      return;
    }

    const detach = session.subscribeRetirement(this.resetSession);

    try {
      await this.closing;

      if (this.retired || !session.active || this.formState) {
        return;
      }

      await this.optionsPanelService.open(this.panel, () => {
        if (this.retired || !session.active || this.formState) {
          return;
        }

        const draft = this.createDraft();
        this.detach = detach;
        this.draft.set(Equal.byReferenceUnsafe(draft));
      });
    } finally {
      if (this.detach !== detach) {
        detach();
      }
    }
  };

  private readonly resetSession = (): void => {
    this.optionsPanelService.invalidate(this.panel);
    void this.dispose().catch(error => console.error(error));
  };

  dispose(): Promise<void> {
    this.detach?.();
    this.detach = undefined;

    for (const dismiss of this.confirmations) {
      dismiss();
    }

    this.confirmations.clear();
    const draft = this.formState;

    if (draft) {
      this.draft.set(null);
      const closing = draft.dispose();
      this.closing = closing.catch(() => undefined);

      return closing;
    }

    return this.closing;
  }

  [Symbol.asyncDispose](): Promise<void> {
    this.retired = true;
    this.optionsPanelService.closeTask.removeHandler(this.closeHandler);
    this.optionsPanelService.invalidate(this.panel);

    return this.dispose();
  }

  private readonly closeHandler: IExecutorHandler<OptionsPanelCloseEventData> = async (data, contexts) => {
    const draft = this.formState;

    if (!draft || !this.optionsPanelService.isOpen(this.panel)) {
      return;
    }

    if (data === 'after') {
      await this.dispose();
      return;
    }

    if (!draft.isChanged) {
      return;
    }

    const dialog = this.commonDialogService.open(ConfirmationDialog, {
      title: 'ui_discard_changes',
      message: 'ui_discard_changes_message',
      confirmActionText: 'ui_discard',
      cancelActionText: 'ui_keep_editing',
    });

    const dismiss = () => this.commonDialogService.rejectDialog(dialog);
    this.confirmations.add(dismiss);

    if (draft !== this.formState) {
      dismiss();
    }

    const { status } = await dialog.finally(() => this.confirmations.delete(dismiss));

    if (status === DialogueStateResult.Rejected || this.formState !== draft) {
      ExecutorInterrupter.interrupt(contexts);
    }
  };
}
