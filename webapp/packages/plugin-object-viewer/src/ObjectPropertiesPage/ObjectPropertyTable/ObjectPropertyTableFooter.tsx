/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { s, type TableState, useS } from '@cloudbeaver/core-blocks';
import { useDataContextLink } from '@cloudbeaver/core-data-context';
import { useService } from '@cloudbeaver/core-di';
import {
  DATA_CONTEXT_NAV_FILTER_NODE,
  DATA_CONTEXT_NAV_NODE_ID,
  DATA_CONTEXT_NAV_NODES,
  type NavNode,
  NavNodeInfoResource,
} from '@cloudbeaver/core-navigation-tree';
import { resourceKeyList } from '@cloudbeaver/core-resource';
import { MenuBar, MenuBarGroupStyles, MenuBarItemStyles, MenuBarStyles } from '@cloudbeaver/core-ui';
import { useMenu } from '@cloudbeaver/core-view';

import { MENU_OBJECT_VIEWER_FOOTER } from './MENU_OBJECT_VIEWER_FOOTER.js';

interface Props {
  state: TableState;
  nodeId: string;
  className?: string;
  style?: React.CSSProperties;
}

export const ObjectPropertyTableFooter = observer<Props>(function ObjectPropertyTableFooter({ state, nodeId, className, style }) {
  const styles = useS(MenuBarStyles, MenuBarItemStyles, MenuBarGroupStyles);
  const navNodeInfoResource = useService(NavNodeInfoResource);
  const menu = useMenu({ menu: MENU_OBJECT_VIEWER_FOOTER });

  function getSelected() {
    return navNodeInfoResource.get(resourceKeyList(state.selectedList)).filter(Boolean) as NavNode[];
  }

  useDataContextLink(menu.context, (context, id) => {
    context.set(DATA_CONTEXT_NAV_NODES, getSelected, id);
    context.set(DATA_CONTEXT_NAV_NODE_ID, nodeId, id);
    context.set(DATA_CONTEXT_NAV_FILTER_NODE, navNodeInfoResource.get(nodeId), id);
  });

  return <MenuBar className={s(styles, { floating: true, withLabel: true }, className)} style={style} menu={menu} compact={false} />;
});
