/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { memo } from 'react';
import { describe, expect, test, vi } from 'vitest';

import { PlaceholderContainer } from './PlaceholderContainer.js';

describe('PlaceholderContainer', () => {
  test('keeps a loading slot associated with its ordered contribution', () => {
    const container = new PlaceholderContainer<{ showField: boolean }>();
    const existing = memo(() => null);
    const field = () => null;
    const getLoadingSlot = vi.fn(() => 'Loading field');

    container.add(existing, 2);
    container.register({ component: field, order: 1, isHidden: props => !props.showField, getLoadingSlot });

    const [registration] = container.get();
    expect(registration?.component).toBe(field);
    expect(registration?.getLoadingSlot?.()).toBe('Loading field');
    expect(container.getDisplayed({ showField: false }).map(entry => entry.component)).toEqual([existing]);
    expect(container.getDisplayed({ showField: true }).map(entry => entry.component)).toEqual([field, existing]);
  });
});
