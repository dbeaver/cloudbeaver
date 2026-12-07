/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createElement, type ReactElement, useSyncExternalStore } from 'react';

import {
  Loader,
  Pane,
  Placeholder,
  ResizerControls,
  s,
  SlideDialog,
  Split,
  useSWithTheme,
  type useSplitUserState,
  type PlaceholderContainer,
} from '@cloudbeaver/core-blocks';
import type { OptionsPanelService } from '@cloudbeaver/core-ui';

import { PANEL_ID_MAIN_CONTENT } from './AppScreenService.js';
import style from './RightArea.module.css';
import type { ShellThemeReader } from './ShellThemeContext.js';

export interface IRightAreaProps {
  theme: ShellThemeReader;
  bindOptionsPanel: () => Pick<OptionsPanelService, 'subscribe' | 'getSnapshot' | 'close'>;
  topContainer: PlaceholderContainer;
  bottomContainer: PlaceholderContainer;
  className?: string;
}

export function useRightAreaBindings({ theme, bindOptionsPanel }: IRightAreaProps): {
  styles: typeof style;
  optionsPanelService: ReturnType<IRightAreaProps['bindOptionsPanel']>;
} {
  const styles = useSWithTheme(theme, style);
  const optionsPanelService = bindOptionsPanel();

  return { styles, optionsPanelService };
}

export function useRightAreaLayout(
  { styles, optionsPanelService }: ReturnType<typeof useRightAreaBindings>,
  splitState: ReturnType<typeof useSplitUserState>,
  { topContainer, bottomContainer, className }: Pick<IRightAreaProps, 'topContainer' | 'bottomContainer' | 'className'>,
): ReactElement {
  const { active, panelComponent } = useSyncExternalStore(
    optionsPanelService.subscribe,
    optionsPanelService.getSnapshot,
    optionsPanelService.getSnapshot,
  );

  const OptionsPanel = panelComponent === null ? () => null : panelComponent();

  const toolsDisabled = bottomContainer.getDisplayed({}).length === 0;

  function close() {
    optionsPanelService.close();
  }

  return (
    <div data-panel-id={PANEL_ID_MAIN_CONTENT} tabIndex={-1} className={s(styles, { container: true }, className)}>
      <Split {...splitState} sticky={30} split="horizontal" mode={toolsDisabled ? 'minimize' : splitState.mode} disable={toolsDisabled} keepRatio>
        <Pane className={s(styles, { pane: true })}>
          <Loader className={s(styles, { loader: true })} suspense>
            <Placeholder container={topContainer} />
          </Loader>
        </Pane>
        <ResizerControls />
        <Pane className={s(styles, { pane: true })} basis="30%" main>
          <Loader className={s(styles, { loader: true })} suspense>
            <Placeholder container={bottomContainer} />
          </Loader>
        </Pane>
      </Split>
      <SlideDialog open={active} onClose={close}>
        {createElement(OptionsPanel)}
      </SlideDialog>
    </div>
  );
}
