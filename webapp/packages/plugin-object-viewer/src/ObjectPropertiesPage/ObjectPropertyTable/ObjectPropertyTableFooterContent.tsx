/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useAtomValue } from '@effect/atom-react';
import { observer } from 'mobx-react-lite';

import { s, useS } from '@cloudbeaver/core-blocks';
import { type IConnectionInfoParams, useConnectionTypeColor } from '@cloudbeaver/core-connections';
import { useDataContextLink } from '@cloudbeaver/core-data-context';
import { DATA_CONTEXT_NAV_NODES, type NavNode } from '@cloudbeaver/core-navigation-tree';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { MenuBar, MenuBarGroupStyles, MenuBarItemStyles, MenuBarStyles } from '@cloudbeaver/core-ui';
import { type IMenuBinding, type IMenuData, useBoundMenu, useMenu } from '@cloudbeaver/core-view';
import { useNavigationNodes, useNavigationWritePending } from '@cloudbeaver/plugin-navigation-tree';

import { DATA_CONTEXT_OBJECT_TABLE_NAVIGATION_WRITE_PENDING } from './DATA_CONTEXT_OBJECT_TABLE_NAVIGATION_WRITE_PENDING.js';
import { MENU_OBJECT_VIEWER_FOOTER } from './MENU_OBJECT_VIEWER_FOOTER.js';
import type { ObjectTableSelection } from './Table/useObjectTableSelection.js';

export interface IObjectPropertyTableFooterProps {
  selection: ObjectTableSelection;
  className?: string;
  connectionKey?: IConnectionInfoParams;
}

type BoundProps = IObjectPropertyTableFooterProps & { binding: IMenuBinding };

function createObjectPropertyTableFooter<T extends IObjectPropertyTableFooterProps>(useMenuData: (props: T) => IMenuData): React.FC<T> {
  return observer<T>(function ObjectPropertyTableFooterContent(props) {
    const { selection, className, connectionKey } = props;
    const styles = useS(MenuBarStyles, MenuBarItemStyles, MenuBarGroupStyles);
    const { getNode } = useNavigationNodes();
    const writePending = useNavigationWritePending();
    const menu = useMenuData(props);
    const session = useEffectSession();
    useAtomValue(selection);
    const background = useConnectionTypeColor(connectionKey);

    function getSelected() {
      return session?.active ? Array.from(session.registry.get(selection), getNode).filter((node): node is NavNode => node !== undefined) : [];
    }

    useDataContextLink(menu.context, (context, id) => {
      context.set(DATA_CONTEXT_NAV_NODES, getSelected, id);
      context.set(DATA_CONTEXT_OBJECT_TABLE_NAVIGATION_WRITE_PENDING, writePending, id);
    });

    return <MenuBar className={s(styles, { floating: true, withLabel: true }, className)} style={{ background }} menu={menu} compact={false} />;
  });
}

export const ObjectPropertyTableFooterContent = createObjectPropertyTableFooter(() => useMenu({ menu: MENU_OBJECT_VIEWER_FOOTER }));

export const BoundObjectPropertyTableFooterContent = createObjectPropertyTableFooter<BoundProps>(({ binding }) =>
  useBoundMenu(binding, { menu: MENU_OBJECT_VIEWER_FOOTER }),
);
