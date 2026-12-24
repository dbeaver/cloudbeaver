/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { act, cleanup, render } from '@testing-library/react';
import { lazy, useDeferredValue } from 'react';
import { afterEach, expect, it } from 'vitest';

import { Loader } from './Loader.js';

afterEach(cleanup);

function Screen({ children }: React.PropsWithChildren) {
  const items = useDeferredValue(children);

  return (
    <Loader suspense hideMessage>
      <nav>
        <Loader suspense fallback="Skeleton">
          {items}
        </Loader>
      </nav>
      <input aria-label="Server name" />
    </Loader>
  );
}

it('shows the menu fallback only on initial load and keeps the current screen visible', async () => {
  const initial = Promise.withResolvers<void>();
  const later = Promise.withResolvers<void>();
  const Settings = lazy(() => initial.promise.then(() => ({ default: () => <span>Settings</span> })));
  const Clouds = lazy(() => later.promise.then(() => ({ default: () => <span>Clouds</span> })));
  const screen = (showClouds: boolean) => (
    <Screen>
      <Settings />
      {showClouds && <Clouds />}
    </Screen>
  );

  const { rerender, getByRole, getByText, queryByText } = render(screen(false));
  const field = getByRole('textbox');
  field.focus();

  expect(field).toBeVisible();
  expect(getByText('Skeleton')).toBeVisible();

  await act(() => {
    initial.resolve();
    return initial.promise;
  });

  rerender(screen(true));

  expect(getByText('Settings')).toBeVisible();
  expect(queryByText('Clouds')).toBeNull();
  expect(queryByText('Skeleton')).toBeNull();
  expect(field).toHaveFocus();

  await act(() => {
    later.resolve();
    return later.promise;
  });

  expect(getByText('Clouds')).toBeVisible();
  expect(field).toHaveFocus();
});
