/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { useMemo } from 'react';

import { Loader, s, useAutoLoad, useAutoLoadWith, useS } from '@cloudbeaver/core-blocks';
import { Menubar, MenuProvider, useMenubarStore } from '@dbeaver/ui-kit';

import { ContextMenu, ContextMenuWithExpiry } from '../ContextMenu.js';
import { MenuContext, type IMenuContext } from '../MenuContext.js';
import { RenderMenuItems } from '../RenderMenuItems.js';
import type { IMenuBarProps } from './IMenuBarProps.js';
import style from './MenuBar.module.css';
import { MenuBarGroup } from './MenuBarGroup.js';
import { MenuBarGroupArrow } from './MenuBarGroupArrow.js';
import { MenuBarItem } from './MenuBarItem.js';

function createMenuBar(
  useLoad: (component: { name: string }, menu: IMenuBarProps['menu']) => void,
  directMenuComponent?: typeof ContextMenu,
): React.FC<IMenuBarProps> {
  return observer<IMenuBarProps>(function MenuBar({ menu, compact = true, rtl, className, ref, ...props }) {
    const styles = useS(style);
    const items = menu.items.filter(item => !item.hidden);
    useLoad(MenuBar, menu);
    const menubarStore = useMenubarStore({ rtl });
    const menuContext = useMemo<IMenuContext>(() => ({ menu, rtl }), [menu, rtl]);

    if (!items.length) {
      return null;
    }

    return (
      <MenuContext value={menuContext}>
        <Menubar ref={ref} store={menubarStore} className={s(styles, { menuBar: true }, className)} focusable {...props}>
          <MenuProvider>
            <Loader suspense small inline>
              <RenderMenuItems
                menu={menu}
                onlyIcons={compact}
                placement="bottom-start"
                showSubmenuOnHover={false}
                menuComponent={ContextMenu}
                directMenuComponent={directMenuComponent}
                itemComponent={MenuBarItem}
                groupComponent={MenuBarGroup}
                groupArrowComponent={MenuBarGroupArrow}
              />
            </Loader>
          </MenuProvider>
        </Menubar>
      </MenuContext>
    );
  });
}

export const MenuBarContent = createMenuBar((component, menu) => useAutoLoad(component, menu.loaders, true, false, true));

export const BoundMenuBarContent = createMenuBar(
  (component, menu) => useAutoLoadWith(menu.binding!.loaderExpiry!, component, menu.loaders, true, false, true),
  ContextMenuWithExpiry,
);
