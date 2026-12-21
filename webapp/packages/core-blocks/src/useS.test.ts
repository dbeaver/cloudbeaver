/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { AtomRef } from 'effect/reactivity';

import { useSWithTheme } from './useS.js';

const light = { id: 'light', class: 'light', type: 'light' } as const;
const theme = {
  getThemeSnapshot: () => light,
  subscribeTheme: () => () => {},
  mapStyles: <T>(styles: T[]) => styles,
};

it('shares a style load between components and keeps the remaining consumer live', async () => {
  const pending = Promise.withResolvers<{ label: string }>();
  const load = vi.fn(() => pending.promise);
  const first = renderHook(() => useSWithTheme(theme, load));
  const second = renderHook(() => useSWithTheme(theme, load));
  first.unmount();
  await act(() => {
    pending.resolve({ label: 'ready' });
    return pending.promise;
  });

  expect(second.result.current.label).toBe('ready');
  expect(load).toHaveBeenCalledTimes(1);
});

it('tracks theme changes and partitions identical theme ids between application owners', async () => {
  const appearance = AtomRef.make({ ...light, id: 'light' });
  const source = { ...theme, getThemeSnapshot: () => appearance.value, subscribeTheme: (notify: () => void) => appearance.subscribe(notify) };
  const load = vi.fn((id: string) => Promise.resolve({ label: id }));
  const { result, rerender } = renderHook(owner => useSWithTheme(owner, load), { initialProps: source });
  await act(() => {
    appearance.set({ ...light, id: 'dark' });
    return Promise.resolve();
  });

  expect(result.current.label).toBe('dark');
  await act(() => {
    rerender({ ...source });
    return Promise.resolve();
  });

  expect(result.current.label).toBe('dark');
  expect(load.mock.calls).toEqual([['light'], ['dark'], ['dark']]);
});

it('ignores a late selector when its replacement has already resolved', async () => {
  const previous = Promise.withResolvers<{ label: string }>();
  const next = Promise.withResolvers<{ label: string }>();
  const base = { label: 'base' };
  const { result, rerender } = renderHook(load => useSWithTheme(theme, base, load), { initialProps: () => previous.promise });
  rerender(() => next.promise);
  expect(result.current.label).toBe('base');
  await act(() => {
    next.resolve({ label: 'next' });
    return next.promise;
  });

  expect(result.current.label).toBe('base next');
  await act(() => {
    previous.resolve({ label: 'old' });
    return previous.promise;
  });

  expect(result.current.label).toBe('base next');
});
