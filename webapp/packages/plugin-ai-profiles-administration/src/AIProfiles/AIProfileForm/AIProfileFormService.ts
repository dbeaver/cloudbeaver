/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Equal } from 'effect';
import { AtomRef } from 'effect/reactivity';

import { ConfirmationDialog, importLazyComponent } from '@cloudbeaver/core-blocks';
import { injectable } from '@cloudbeaver/core-di';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { AIProfileCredentialsService, AIProfilesResource } from '@cloudbeaver/plugin-ai-profiles';
import { AIEngineDescriptorAccess } from '../AIEngineDescriptorAccess.js';
import { CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';
import { ExecutorInterrupter, type IExecutorHandler } from '@cloudbeaver/core-executor';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { FormBaseService, FormMode, FormState, OptionsPanelService, type OptionsPanelCloseEventData } from '@cloudbeaver/core-ui';
import { uuid } from '@cloudbeaver/core-utils';

import type { IAIProfileFormState } from './IAIProfileFormState.js';

const AIProfileForm = importLazyComponent(() => import('./AIProfileForm.js').then(m => m.AIProfileForm));

const formGetter = () => AIProfileForm;

@injectable(() => [
  LocalizationService,
  NotificationService,
  OptionsPanelService,
  CommonDialogService,
  AIProfilesResource,
  AIProfileCredentialsService,
  AIEngineDescriptorAccess,
  EffectCompatibilityBootstrap,
])
export class AIProfileFormService extends FormBaseService<IAIProfileFormState> {
  private readonly draft = AtomRef.make<FormState<IAIProfileFormState> | null>(null);
  private detach?: () => void;
  private retired = false;
  private closing: Promise<void> = Promise.resolve();
  private readonly confirmations = new Set<() => void>();
  readonly subscribe = (listener: () => void): (() => void) => this.draft.subscribe(listener);
  readonly getSnapshot = (): FormState<IAIProfileFormState> | null => this.draft.value;

  get formState(): FormState<IAIProfileFormState> | null {
    return this.draft.value;
  }

  constructor(
    localizationService: LocalizationService,
    notificationService: NotificationService,
    private readonly optionsPanelService: OptionsPanelService,
    private readonly commonDialogService: CommonDialogService,
    readonly aiProfilesResource: AIProfilesResource,
    readonly aiProfileCredentialsService: AIProfileCredentialsService,
    readonly aiEngineDescriptorAccess: AIEngineDescriptorAccess,
    private readonly effects: EffectCompatibilityBootstrap,
  ) {
    super(localizationService, notificationService, 'AIProfileForm');

    this.optionsPanelService.closeTask.addHandler(this.closeHandler);
  }

  async open(profileId: string | null, profileName?: string): Promise<boolean> {
    const session = this.effects.applicationIfInitialized?.current;

    if (this.retired || !session?.active || this.optionsPanelService.isOpen(formGetter)) {
      return false;
    }

    const detach = session.subscribeRetirement(() => {
      this.optionsPanelService.invalidate(formGetter);
      void this.clearFormState().catch(error => console.error(error));
    });

    try {
      return await this.optionsPanelService.open(formGetter, () => {
        if (this.retired || !session.active || this.formState) {
          return;
        }

        const form = new FormState<IAIProfileFormState>(this, {
          profileId: profileId ?? uuid(),
          name: profileName ?? '',
        }).setMode(profileId ? FormMode.Edit : FormMode.Create);

        this.detach = detach;
        this.draft.set(Equal.byReferenceUnsafe(form));
      });
    } finally {
      if (this.detach !== detach) {
        detach();
      }
    }
  }

  async close(): Promise<void> {
    if (this.optionsPanelService.isOpen(formGetter)) {
      await this.optionsPanelService.close();
    }
  }

  [Symbol.asyncDispose](): Promise<void> {
    this.retired = true;
    this.optionsPanelService.closeTask.removeHandler(this.closeHandler);
    this.optionsPanelService.invalidate(formGetter);

    return this.clearFormState();
  }

  private readonly closeHandler: IExecutorHandler<OptionsPanelCloseEventData> = async (data, contexts) => {
    const form = this.formState;

    if (!form || !this.optionsPanelService.isOpen(formGetter)) {
      return;
    }

    if (data === 'after') {
      await this.clearFormState();
      return;
    }

    if (!form.isChanged) {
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

    if (form !== this.formState) {
      dismiss();
    }

    const { status } = await dialog.finally(() => this.confirmations.delete(dismiss));

    if (status === DialogueStateResult.Rejected || this.formState !== form) {
      ExecutorInterrupter.interrupt(contexts);
    }
  };

  private clearFormState(): Promise<void> {
    this.detach?.();
    this.detach = undefined;

    for (const dismiss of this.confirmations) {
      dismiss();
    }

    this.confirmations.clear();
    const form = this.formState;

    if (form) {
      this.draft.set(null);
      this.closing = form.dispose();
    }

    return this.closing;
  }
}
