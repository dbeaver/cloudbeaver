/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Equal } from 'effect';
import { AtomRef } from 'effect/reactivity';

import { injectable } from '@cloudbeaver/core-di';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { NotificationService } from '@cloudbeaver/core-events';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { FormBaseService, FormMode, FormState } from '@cloudbeaver/core-ui';

import type { IProjectInfoFormState } from './IProjectInfoFormState.js';
import { ProjectInfoOptionsPanelService } from './ProjectInfoOptionsPanelService.js';

@injectable(() => [LocalizationService, NotificationService, ProjectInfoOptionsPanelService, EffectCompatibilityBootstrap])
export class ProjectInfoFormService extends FormBaseService<IProjectInfoFormState> {
  private readonly draft = AtomRef.make<FormState<IProjectInfoFormState> | null>(null);
  private detach?: () => void;
  private revision = 0;
  private retired = false;
  private closing: Promise<void> = Promise.resolve();
  readonly subscribe = (listener: () => void): (() => void) => this.draft.subscribe(listener);
  readonly getSnapshot = (): FormState<IProjectInfoFormState> | null => this.draft.value;

  get formState(): FormState<IProjectInfoFormState> | null {
    return this.draft.value;
  }

  constructor(
    localizationService: LocalizationService,
    notificationService: NotificationService,
    private readonly projectInfoOptionsPanelService: ProjectInfoOptionsPanelService,
    private readonly effects: EffectCompatibilityBootstrap,
  ) {
    super(localizationService, notificationService, 'ProjectInfoForm');

    projectInfoOptionsPanelService.onClose.addHandler(this.onClose);
  }

  readonly open = async (projectId: string, tabId?: string): Promise<boolean> => {
    const session = this.effects.applicationIfInitialized?.current;

    if (this.retired || !session?.active) {
      return false;
    }

    const panel = this.projectInfoOptionsPanelService;
    const revision = ++this.revision;
    const current = () => !this.retired && session.active && revision === this.revision;
    const detach = session.subscribeRetirement(this.resetSession);

    try {
      if (!panel.isOpen() && !(await panel.open(tabId))) {
        return false;
      }

      if (!current() || !panel.isOpen()) {
        return false;
      }

      if (this.formState?.state.projectId !== projectId) {
        await this.releaseDraft();

        if (!current() || !panel.isOpen()) {
          return false;
        }

        const draft = new FormState<IProjectInfoFormState>(this, { projectId }).setMode(FormMode.Edit);
        this.detach = detach;
        this.draft.set(Equal.byReferenceUnsafe(draft));
      }

      panel.itemId = tabId ?? null;

      return true;
    } finally {
      if (this.detach !== detach) {
        detach();
      }
    }
  };

  readonly close = (): Promise<void> => this.projectInfoOptionsPanelService.close();

  private readonly resetSession = (): void => {
    this.revision++;
    this.projectInfoOptionsPanelService.resetSession();
    void this.releaseDraft().catch(error => console.error(error));
  };

  private readonly onClose = async (phase: 'before' | 'after') => {
    if (phase === 'after') {
      this.revision++;
      await this.releaseDraft();
    }
  };

  private releaseDraft(): Promise<void> {
    this.detach?.();
    this.detach = undefined;
    const draft = this.formState;

    if (draft) {
      this.draft.set(null);
      this.closing = draft.dispose();
    }

    return this.closing;
  }

  [Symbol.asyncDispose](): Promise<void> {
    this.retired = true;
    this.projectInfoOptionsPanelService.onClose.removeHandler(this.onClose);

    return this.releaseDraft();
  }
}
