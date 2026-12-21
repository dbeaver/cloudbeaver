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
import { FormMode, OptionsPanelService, type OptionsPanelCloseEventData } from '@cloudbeaver/core-ui';
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { createElement } from 'react';
import {
  EffectCompatibilityBootstrap,
  type EffectApplicationOwner,
} from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { captureConnectionLifetime, type IConnectionInfoParams } from '@cloudbeaver/core-connections';

import { ConnectionPreferencesFormState } from './ConnectionPreferencesForm/ConnectionPreferencesFormState.js';
import { ConnectionPreferencesFormService } from './ConnectionPreferencesForm/ConnectionPreferencesFormService.js';

const ConnectionPreferencesPanel = importLazyComponent(() => import('./ConnectionPreferencesPanel.js').then(m => m.ConnectionPreferencesPanel));

@injectable(() => [OptionsPanelService, ConnectionPreferencesFormService, EffectCompatibilityBootstrap])
export class ConnectionPreferencesPanelService {
  private readonly renderPanel = () => createElement(ConnectionPreferencesPanel, { panel: this });
  private readonly formGetter = () => this.renderPanel;
  private readonly draft = AtomRef.make<ConnectionPreferencesFormState | null>(null);
  private detach?: () => void;
  private retired = false;
  private closing: Promise<void> = Promise.resolve();
  readonly getSnapshot = (): ConnectionPreferencesFormState | null => this.draft.value;
  readonly subscribe = (listener: () => void): (() => void) => this.draft.subscribe(listener);

  constructor(
    private readonly optionsPanelService: OptionsPanelService,
    private readonly connectionPreferencesFormService: ConnectionPreferencesFormService,
    private readonly effects: EffectApplicationOwner,
  ) {
    this.optionsPanelService.closeTask.addHandler(this.onClose);
  }

  private readonly onClose = (event: OptionsPanelCloseEventData) => {
    if (event === 'after' && this.optionsPanelService.isOpen(this.formGetter)) {
      return this.clear();
    }

    return undefined;
  };

  private clear(): Promise<void> {
    this.detach?.();
    this.detach = undefined;
    const state = this.draft.value;

    if (state) {
      this.draft.set(null);
      this.closing = Promise.all([this.closing, state.dispose()]).then(() => undefined);
    }

    return this.closing;
  }

  [Symbol.asyncDispose](): Promise<void> {
    this.retired = true;
    this.optionsPanelService.closeTask.removeHandler(this.onClose);
    this.optionsPanelService.invalidate(this.formGetter);

    return this.clear();
  }

  async open(connectionKey: IConnectionInfoParams): Promise<boolean> {
    if (this.retired) {
      return false;
    }

    const session = this.effects.application.current;

    if (!session?.active) {
      return false;
    }

    const lifetime = captureConnectionLifetime(session);
    const { projectId, connectionId } = connectionKey;
    const detach = session.subscribeRetirement(() => {
      this.optionsPanelService.invalidate(this.formGetter);
      void this.clear();
    });

    try {
      const opened = await this.optionsPanelService.open(this.formGetter, () => {
        if (this.retired || !lifetime.current()) {
          this.optionsPanelService.invalidate(this.formGetter);
          return;
        }

        const draft = new ConnectionPreferencesFormState(this.connectionPreferencesFormService, { projectId, connectionId }, lifetime);
        draft.setMode(FormMode.Edit);
        this.detach = detach;
        this.draft.set(Equal.byReferenceUnsafe(draft));
      });

      return opened && this.detach === detach;
    } finally {
      if (this.detach !== detach) {
        detach();
      }
    }
  }

  async close(): Promise<void> {
    if (this.optionsPanelService.isOpen(this.formGetter)) {
      await this.optionsPanelService.close();
    }
  }
}
