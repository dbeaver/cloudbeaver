/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { renderHook } from '@testing-library/react';
import { expect, test } from 'vitest';

import { useS } from './useS.js';

test('combines and updates static styles without a theme provider', () => {
  const { result, rerender } = renderHook(({ override }) => useS({ button: 'base' }, { button: override }), {
    initialProps: { override: 'first' },
  });

  expect(result.current.button).toBe('base first');
  rerender({ override: 'second' });
  expect(result.current.button).toBe('base second');
});
