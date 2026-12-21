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
import { FormMode } from '@cloudbeaver/core-ui';

import { AdministrationAISettingsFormService } from './AISettingsForm/AdministrationAISettingsFormService.js';
import { AdministrationAISettingsFormState } from './AISettingsForm/AdministrationAISettingsFormState.js';

@injectable(() => [AdministrationAISettingsFormService, EffectCompatibilityBootstrap])
export class AISettingsService {
  private readonly draft = AtomRef.make<AdministrationAISettingsFormState | null>(null);
  private detach?: () => void;
  private closing: Promise<void> = Promise.resolve();
  readonly subscribe = (listener: () => void): (() => void) => this.draft.subscribe(listener);
  readonly getSnapshot = (): AdministrationAISettingsFormState | null => this.draft.value;

  get formState(): AdministrationAISettingsFormState | null {
    return this.draft.value;
  }

  constructor(
    private readonly administrationAISettingsFormService: AdministrationAISettingsFormService,
    private readonly effects: EffectCompatibilityBootstrap,
  ) {}

  async create(): Promise<void> {
    const session = this.effects.applicationIfInitialized?.current;
    await this.dispose();

    if (!session?.active || this.formState) {
      return;
    }

    const form = new AdministrationAISettingsFormState(this.administrationAISettingsFormService);
    form.setMode(FormMode.Edit);
    this.detach = session.subscribeRetirement(() => {
      void this.dispose().catch(error => console.error(error));
    });

    this.draft.set(Equal.byReferenceUnsafe(form));
  }

  dispose(): Promise<void> {
    this.detach?.();
    this.detach = undefined;
    const form = this.formState;

    if (form) {
      this.draft.set(null);
      this.closing = form.dispose();
    }

    return this.closing;
  }
}
