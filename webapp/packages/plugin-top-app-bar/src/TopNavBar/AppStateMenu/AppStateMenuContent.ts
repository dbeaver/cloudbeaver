/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { createElement } from 'react';

import { AppAuthService } from '@cloudbeaver/core-authentication';
import { Loader, s, SContext, type StyleRegistry, useS } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { MenuBar, MenuBarItemStyles, MenuBarStyles } from '@cloudbeaver/core-ui';
import { type IMenuBinding, type IMenuData, useBoundMenu, useMenu } from '@cloudbeaver/core-view';

import style from '../shared/TopMenuWrapper.module.css';
import AppMenuBarItemStyles from './AppStateMenu.module.css';
import { MENU_APP_STATE } from './MENU_APP_STATE.js';

const registry: StyleRegistry = [
  [
    MenuBarItemStyles,
    {
      mode: 'append',
      styles: [AppMenuBarItemStyles],
    },
  ],
  [
    MenuBarStyles,
    {
      mode: 'append',
      styles: [AppMenuBarItemStyles],
    },
  ],
];

type AuthenticationReader = Pick<AppAuthService, 'authenticated'>;
type BoundProps = { authentication: AuthenticationReader };
type ShellAppStateMenuProps = BoundProps & { menu: IMenuBinding };

function useAppStateMenu(): IMenuData {
  return useMenu({ menu: MENU_APP_STATE });
}

function createAppStateMenuContent<T extends object>(
  useAuthentication: (props: T) => AuthenticationReader,
  useMenuData: (props: T) => IMenuData = useAppStateMenu,
): React.FC<T> {
  return observer(function AppStateMenuContent(props: T) {
    const styles = useS(AppMenuBarItemStyles, style);
    const menu = useMenuData(props);
    const { authenticated } = useAuthentication(props);

    if (!authenticated) {
      return null;
    }

    return createElement(
      SContext,
      { registry },
      createElement(
        'div',
        { className: s(styles, { menuWrapper: true, appStateMenu: true }) },
        createElement(
          Loader,
          { className: s(styles, { loader: true }, 'secondary'), secondary: true, suspense: true, small: true, inline: true },
          createElement(MenuBar, { menu }),
        ),
      ),
    );
  });
}

export const AppStateMenuContent = createAppStateMenuContent(() => useService(AppAuthService));
export const BoundAppStateMenuContent = createAppStateMenuContent<BoundProps>(({ authentication }) => authentication);
export const ShellAppStateMenuContent = createAppStateMenuContent<ShellAppStateMenuProps>(
  ({ authentication }) => authentication,
  ({ menu }) => useBoundMenu(menu, { menu: MENU_APP_STATE }),
);
