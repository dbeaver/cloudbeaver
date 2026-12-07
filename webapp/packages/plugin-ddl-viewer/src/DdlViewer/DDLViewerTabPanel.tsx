/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { Loader, s, useS } from '@cloudbeaver/core-blocks';
import { useDataContextLink } from '@cloudbeaver/core-data-context';
import { DATA_CONTEXT_NAV_NODE } from '@cloudbeaver/core-navigation-tree';
import { MenuBar, MenuBarGroupStyles, MenuBarItemStyles, MenuBarStyles } from '@cloudbeaver/core-ui';
import { useMenu } from '@cloudbeaver/core-view';
import { useCodemirrorExtensions } from '@cloudbeaver/plugin-codemirror6';
import { type NavNodeTransformViewComponent, useNode } from '@cloudbeaver/plugin-navigation-tree';
import { SQLCodeEditor, useSqlDialectExtension } from '@cloudbeaver/plugin-sql-editor-codemirror';

import { DATA_CONTEXT_DDL_VIEWER_NODE } from './DATA_CONTEXT_DDL_VIEWER_NODE.js';
import { DATA_CONTEXT_DDL_VIEWER_QUERY } from './DATA_CONTEXT_DDL_VIEWER_QUERY.js';
import style from './DDLViewerTabPanel.module.css';
import { MENU_DDL_VIEWER_FOOTER } from './MENU_DDL_VIEWER_FOOTER.js';
import { useDdlEntityQuery } from './useDdlEntityQuery.js';
import { useDdlConnectionDialect } from './useDdlConnectionDialect.js';
import { DATA_CONTEXT_FULL_DDL, useFullDdl } from './useFullDdl.js';

export function createDDLViewerTabPanel(useDdlQuery: typeof useDdlEntityQuery): NavNodeTransformViewComponent {
  return observer<Parameters<NavNodeTransformViewComponent>[0]>(function DDLViewerTabPanel({ nodeId }) {
    const styles = useS(style, MenuBarStyles, MenuBarItemStyles, MenuBarGroupStyles);
    const menu = useMenu({ menu: MENU_DDL_VIEWER_FOOTER });
    const { node } = useNode(nodeId);
    const fullDdl = useFullDdl(nodeId);

    const dialect = useDdlConnectionDialect(nodeId);
    const sqlDialect = useSqlDialectExtension(dialect);
    const extensions = useCodemirrorExtensions();

    if (sqlDialect) {
      extensions.set(...sqlDialect);
    }

    const { query, loading } = useDdlQuery(nodeId, fullDdl.enabled);

    useDataContextLink(menu.context, (context, id) => {
      context.set(DATA_CONTEXT_NAV_NODE, node, id);
      context.set(DATA_CONTEXT_DDL_VIEWER_NODE, nodeId, id);
      context.set(DATA_CONTEXT_DDL_VIEWER_QUERY, query, id);
      context.set(DATA_CONTEXT_FULL_DDL, fullDdl, id);
    });

    if (loading) {
      return <Loader />;
    }

    return (
      <div className={s(styles, { wrapper: true })}>
        <SQLCodeEditor className={s(styles, { sqlCodeEditorLoader: true })} value={query} extensions={extensions} readonly />
        <MenuBar className={s(styles, { menuBar: true, floating: true, withLabel: true })} menu={menu} compact={false} />
      </div>
    );
  });
}

export const DDLViewerTabPanel = createDDLViewerTabPanel(useDdlEntityQuery);
