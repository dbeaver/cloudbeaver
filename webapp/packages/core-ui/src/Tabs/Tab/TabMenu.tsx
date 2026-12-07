/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { getComputed, type IContextMenuPosition } from '@cloudbeaver/core-blocks';
import { type IDataContext, useDataContextLink } from '@cloudbeaver/core-data-context';
import { type IMenuBinding, type IMenuData, useBoundMenu, useMenu } from '@cloudbeaver/core-view';

import { ContextMenu, ContextMenuWithExpiry } from '../../ContextMenu/ContextMenu.js';
import type { ITabsContext } from '../TabsContext.js';
import { DATA_CONTEXT_TAB_ID } from './DATA_CONTEXT_TAB_ID.js';
import { DATA_CONTEXT_TABS_CONTEXT } from './DATA_CONTEXT_TABS_CONTEXT.js';
import { MENU_TAB } from './MENU_TAB.js';

export interface ITabMenuProps extends React.PropsWithChildren {
  tabId: string;
  state: ITabsContext<any>;
  menuContext?: IDataContext;
  contextMenuPosition?: IContextMenuPosition;
}

type BoundProps = ITabMenuProps & { binding: IMenuBinding };

function createTabMenu<T extends ITabMenuProps>(useTabMenu: (props: T) => IMenuData, Popup: typeof ContextMenu = ContextMenu): React.FC<T> {
  return observer<T>(function TabMenu(props) {
    const { children, tabId, state, contextMenuPosition } = props;
    const menu = useTabMenu(props);

    useDataContextLink(menu.context, (context, id) => {
      context.set(DATA_CONTEXT_TABS_CONTEXT, state, id);
      context.set(DATA_CONTEXT_TAB_ID, tabId, id);
    });

    const hidden = getComputed(() => !menu.items.length || menu.items.every(item => item.hidden));

    if (hidden) {
      return null;
    }

    return (
      <Popup menu={menu} placement="bottom-start" contextMenuPosition={contextMenuPosition}>
        {children}
      </Popup>
    );
  });
}

export const TabMenu = createTabMenu<ITabMenuProps>(({ menuContext }) => useMenu({ menu: MENU_TAB, context: menuContext }));

function useBoundTabMenu({ binding, menuContext }: BoundProps): IMenuData {
  return useBoundMenu(binding, { menu: MENU_TAB, context: menuContext });
}

export const BoundTabMenu = createTabMenu(useBoundTabMenu);
export const BoundTabMenuWithExpiry = createTabMenu(useBoundTabMenu, ContextMenuWithExpiry);
