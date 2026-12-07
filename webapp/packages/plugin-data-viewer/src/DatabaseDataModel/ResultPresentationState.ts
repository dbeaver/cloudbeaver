/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * You may not use this file except in compliance with the License.
 */
import type { IMetadataStore } from '@cloudbeaver/core-utils';

import { type IPresentationObservation, PresentationValue } from './PresentationValue.js';
import { ValuePanelTabMetadata } from './ValuePanelTabMetadata.js';

interface IValuePanelState extends IPresentationObservation<string> {
  readonly tabsState: IMetadataStore<string, unknown>;
  readonly setCurrentTabId: (tabId: string) => void;
}

export class ResultPresentationState {
  private readonly cellTabs = new Map<string, IValuePanelState>();
  private readonly counting = new PresentationValue<boolean>(false);
  readonly countingObservation: IPresentationObservation<boolean> = this.counting;

  constructor(private readonly createTabMetadata: () => IMetadataStore<string, unknown> = () => new ValuePanelTabMetadata()) {}

  get isCounting(): boolean {
    return this.counting.getSnapshot();
  }

  readonly setCounting = (value: boolean): void => this.counting.set(value);

  valuePanel(elementKey: string | null): IValuePanelState {
    const key = String(elementKey);
    let state = this.cellTabs.get(key);

    if (!state) {
      const selected = new PresentationValue<string>('');

      state = {
        getSnapshot: selected.getSnapshot,
        subscribe: selected.subscribe,
        tabsState: this.createTabMetadata(),
        setCurrentTabId: selected.set,
      };

      this.cellTabs.set(key, state);
    }

    return state;
  }
}
