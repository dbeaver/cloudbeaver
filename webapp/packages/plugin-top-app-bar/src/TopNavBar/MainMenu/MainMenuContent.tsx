/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { AppAuthService } from '@cloudbeaver/core-authentication';
import { Loader, s, useS, useSWithTheme } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { MenuBar } from '@cloudbeaver/core-ui';
import { type IMenuBinding, type IMenuData, useBoundMenu, useMenu } from '@cloudbeaver/core-view';

import style from '../shared/TopMenuWrapper.module.css';
import { MENU_APP_ACTIONS } from './MENU_APP_ACTIONS.js';

type BoundProps = { theme: NonNullable<Parameters<typeof useSWithTheme>[0]> };
type AuthenticationReader = Pick<AppAuthService, 'authenticated'>;
type BoundAuthenticationProps = BoundProps & { authentication: AuthenticationReader };
type ShellMainMenuProps = BoundAuthenticationProps & { menu: IMenuBinding };

function useMainMenuStyles() {
  return useS(style);
}

function useMainMenuAuthentication(): AuthenticationReader {
  return useService(AppAuthService);
}

function useBoundMainMenuStyles({ theme }: BoundProps) {
  return useSWithTheme(theme, style);
}

function useMainMenu(): IMenuData {
  return useMenu({ menu: MENU_APP_ACTIONS });
}

function createMainMenuContent<T extends object>(
  useStyles: (props: T) => ReturnType<typeof useMainMenuStyles>,
  useAuthentication: (props: T) => AuthenticationReader = useMainMenuAuthentication,
  useMenuData: (props: T) => IMenuData = useMainMenu,
): React.FC<T> {
  return observer(function MainMenuContent(props: T) {
    const styles = useStyles(props);
    const menu = useMenuData(props);
    const { authenticated } = useAuthentication(props);

    if (!authenticated) {
      return null;
    }

    return (
      <div className={s(styles, { menuWrapper: true })}>
        <Loader className={s(styles, { loader: true }, 'secondary')} secondary suspense small inline>
          <MenuBar menu={menu} compact={false} />
        </Loader>
      </div>
    );
  });
}

export const MainMenuContent = createMainMenuContent(useMainMenuStyles);
export const BoundMainMenuContent = createMainMenuContent(useBoundMainMenuStyles);
export const BoundAuthenticatedMainMenuContent = createMainMenuContent<BoundAuthenticationProps>(
  useBoundMainMenuStyles,
  ({ authentication }) => authentication,
);

export const ShellMainMenuContent = createMainMenuContent<ShellMainMenuProps>(
  useBoundMainMenuStyles,
  ({ authentication }) => authentication,
  ({ menu }) => useBoundMenu(menu, { menu: MENU_APP_ACTIONS }),
);
