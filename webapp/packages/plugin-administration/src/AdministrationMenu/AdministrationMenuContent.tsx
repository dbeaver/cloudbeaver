/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { AppAuthService } from '@cloudbeaver/core-authentication';
import { s, useS, useSWithTheme } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { MenuBar } from '@cloudbeaver/core-ui';
import { type IMenuBinding, type IMenuData, useBoundMenu, useMenu } from '@cloudbeaver/core-view';
import { TopMenuWrapperStyles } from '@cloudbeaver/plugin-top-app-bar';

import { MENU_APP_ADMINISTRATION_ACTIONS } from './MENU_APP_ADMINISTRATION_ACTIONS.js';

type AuthenticationReader = Pick<AppAuthService, 'authenticated'>;

type MenuInputs = {
  styles: typeof TopMenuWrapperStyles;
  menu: IMenuData;
  authentication: AuthenticationReader;
};

type BoundProps = {
  theme: NonNullable<Parameters<typeof useSWithTheme>[0]>;
  authentication: AuthenticationReader;
  menuBinding: IMenuBinding;
};

function createAdministrationMenuContent<T extends object>(useInputs: (props: T) => MenuInputs): React.FC<T> {
  return observer(function AdministrationMenuContent(props: T) {
    const { styles, menu, authentication } = useInputs(props);

    if (!authentication.authenticated) {
      return null;
    }

    return (
      <div className={s(styles, { menuWrapper: true })}>
        <MenuBar menu={menu} />
      </div>
    );
  });
}

export const AdministrationMenuContent = createAdministrationMenuContent(function useLegacyMenuInputs() {
  const styles = useS(TopMenuWrapperStyles);
  const menu = useMenu({ menu: MENU_APP_ADMINISTRATION_ACTIONS });
  const appAuthService = useService(AppAuthService);

  return { styles, menu, authentication: appAuthService };
});

export const BoundAdministrationMenuContent = createAdministrationMenuContent<BoundProps>(function useBoundMenuInputs({
  theme,
  authentication,
  menuBinding,
}) {
  const styles = useSWithTheme(theme, TopMenuWrapperStyles);
  const menu = useBoundMenu(menuBinding, { menu: MENU_APP_ADMINISTRATION_ACTIONS });

  return { styles, menu, authentication };
});
