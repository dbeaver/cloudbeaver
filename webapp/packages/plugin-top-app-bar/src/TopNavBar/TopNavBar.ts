/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { createElement } from 'react';

import {
  Placeholder,
  PlaceholderContainer,
  s,
  SContext,
  type StyleRegistry,
  TopAppBar,
  useStyleTheme,
  useSWithTheme,
} from '@cloudbeaver/core-blocks';
import { MenuBarItemStyles, MenuBarStyles } from '@cloudbeaver/core-ui';

import TopMenuBarStyles from './shared/TopMenuBar.module.css';
import TopMenuBarItemStyles from './shared/TopMenuBarItem.module.css';

interface Props {
  container: PlaceholderContainer<Record<string, any>>;
  className?: string;
}

const registry: StyleRegistry = [
  [
    MenuBarStyles,
    {
      mode: 'append',
      styles: [TopMenuBarStyles],
    },
  ],
  [
    MenuBarItemStyles,
    {
      mode: 'append',
      styles: [TopMenuBarItemStyles],
    },
  ],
];

export function createTopNavBar<T extends Props>(
  useTheme: (props: T) => Parameters<typeof useSWithTheme>[0],
  renderHeader: (props: T, className: string, children: React.ReactNode) => React.ReactElement,
  ContentPlaceholder: typeof Placeholder = Placeholder,
): React.FC<T> {
  return observer(function TopNavBar(props: T) {
    const { container, className } = props;
    const styles = useSWithTheme(useTheme(props), TopMenuBarStyles, TopMenuBarItemStyles);

    return renderHeader(
      props,
      s(styles, { topMenuBar: true }, className),
      createElement(SContext, { registry }, createElement(ContentPlaceholder<Record<string, any>>, { container })),
    );
  });
}

export const TopNavBar = createTopNavBar<Props>(useStyleTheme, (_, className, children) => createElement(TopAppBar, { className }, children));
