/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { ReactElement, ReactNode } from 'react';

import {
  getComputed,
  Loader,
  Pane,
  ResizerControls,
  s,
  SContext,
  Split,
  useExecutor,
  useSWithTheme,
  type useSplitUserState,
  type StyleRegistry,
} from '@cloudbeaver/core-blocks';
import { SideBarPanel, TabStyles, type TabsContainer } from '@cloudbeaver/core-ui';

import { PANEL_ID_LEFT_SIDEBAR, PANEL_ID_RIGHT_SIDEBAR } from './AppScreenService.js';
import style from './Main.module.css';
import LeftSideBarPanel from './LeftSideBarPanel.module.css';
import type { ShellThemeReader } from './ShellThemeContext.js';

const LEFT_SIDEBAR_PANEL_REGISTRY: StyleRegistry = [
  [
    TabStyles,
    {
      mode: 'append',
      styles: [LeftSideBarPanel],
    },
  ],
];

export interface IMainProps {
  theme: ShellThemeReader;
  bindSideBars: () => { rightTabs: TabsContainer; leftTabs: TabsContainer };
  rightAreaSlot: ReactNode;
}

export function useMainBindings({ theme, bindSideBars }: IMainProps): { styles: typeof style; rightTabs: TabsContainer; leftTabs: TabsContainer } {
  const styles = useSWithTheme(theme, style);
  const { rightTabs, leftTabs } = bindSideBars();

  return { styles, rightTabs, leftTabs };
}

export function useMainLayout(
  { styles, rightTabs, leftTabs }: ReturnType<typeof useMainBindings>,
  splitMainState: ReturnType<typeof useSplitUserState>,
  splitRightState: ReturnType<typeof useSplitUserState>,
  rightAreaSlot: ReactNode,
): ReactElement {
  const sideBarDisabled = getComputed(() => rightTabs.getDisplayed().length === 0);
  const leftBarDisabled = getComputed(() => leftTabs.getDisplayed().length === 0);

  useExecutor({
    executor: rightTabs.onTabSelect,
    handlers: [
      function showPanel() {
        if (splitRightState.mode === 'minimize' && !sideBarDisabled) {
          splitRightState.onModeChange?.('resize');
        }
      },
    ],
  });

  return (
    <Loader className={s(styles, { loader: true })} suspense>
      <main className={s(styles, { space: true })}>
        <Split {...splitMainState} sticky={30} mode={leftBarDisabled ? 'minimize' : splitMainState.mode} disable={leftBarDisabled}>
          <Pane className={s(styles, { pane: true })} basis="250px" main>
            <Loader suspense>
              <SContext registry={LEFT_SIDEBAR_PANEL_REGISTRY}>
                <SideBarPanel container={leftTabs} panelId={PANEL_ID_LEFT_SIDEBAR} />
              </SContext>
            </Loader>
          </Pane>
          <ResizerControls />
          <Pane className={s(styles, { pane: true })}>
            <Split {...splitRightState} mode={sideBarDisabled ? 'minimize' : splitRightState.mode} disable={sideBarDisabled} sticky={30}>
              <Pane className={s(styles, { pane: true })}>{rightAreaSlot}</Pane>
              <ResizerControls />
              <Pane className={s(styles, { pane: true })} basis="400px" main dialogPersistent>
                <Loader className={s(styles, { loader: true })} suspense>
                  <SideBarPanel container={rightTabs} panelId={PANEL_ID_RIGHT_SIDEBAR} />
                </Loader>
              </Pane>
            </Split>
          </Pane>
        </Split>
      </main>
    </Loader>
  );
}
