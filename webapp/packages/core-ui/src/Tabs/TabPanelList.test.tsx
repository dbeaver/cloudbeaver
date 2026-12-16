/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { act, render, screen } from '@testing-library/react';
import { use } from 'react';
import { expect, test, vi } from 'vitest';

import { importLazyComponent } from '@cloudbeaver/core-blocks';
import * as coreDi from '@cloudbeaver/core-di';

import { TabPanelList } from './TabPanelList.js';
import { TabsContainer } from './TabsContainer/TabsContainer.js';
import { TabsState } from './TabsState.js';

test('shows the list fallback until the selected tab skeleton is available', async ({ onTestFinished }) => {
  const useService = vi.spyOn(coreDi, 'useService').mockReturnValue({ mapStyles: (styles: unknown) => styles });
  onTestFinished(() => useService.mockRestore());

  const skeleton = Promise.withResolvers<React.FC>();
  const data = Promise.withResolvers<string>();
  const LoadingPanel = importLazyComponent(() => skeleton.promise);
  const tabs = new TabsContainer('Settings');

  function Panel() {
    return <div>{use(data.promise)}</div>;
  }

  tabs.add({ key: 'info', panel: () => Panel, loadingPanel: () => LoadingPanel });

  await act(() => {
    render(
      <TabsState container={tabs} currentTabId="info" lazy>
        <TabPanelList getLoadingSlot={() => 'Loading settings'} />
      </TabsState>,
    );
  });

  expect(screen.queryByText('Loading settings')).not.toBeNull();

  await act(async () => {
    skeleton.resolve(() => <div>Loading info</div>);
    await skeleton.promise;
  });

  expect(screen.queryByText('Loading info')).not.toBeNull();
  expect(screen.queryByText('Loading settings')).toBeNull();

  await act(async () => {
    data.resolve('Ready');
    await data.promise;
  });

  expect(screen.queryByText('Ready')).not.toBeNull();
  expect(screen.queryByText('Loading info')).toBeNull();
});
