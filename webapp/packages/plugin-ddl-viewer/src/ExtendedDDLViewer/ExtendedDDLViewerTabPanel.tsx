/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { s, useS } from '@cloudbeaver/core-blocks';
import { useDataContextLink } from '@cloudbeaver/core-data-context';
import { DATA_CONTEXT_NAV_NODE } from '@cloudbeaver/core-navigation-tree';
import { MenuBar } from '@cloudbeaver/core-ui';
import { useMenu } from '@cloudbeaver/core-view';
import { useCodemirrorExtensions } from '@cloudbeaver/plugin-codemirror6';
import { type NavNodeTransformViewComponent, useNode } from '@cloudbeaver/plugin-navigation-tree';
import { SQLCodeEditor, useSqlDialectExtension } from '@cloudbeaver/plugin-sql-editor-codemirror';

import { DATA_CONTEXT_DDL_VIEWER_NODE } from '../DdlViewer/DATA_CONTEXT_DDL_VIEWER_NODE.js';
import { DATA_CONTEXT_DDL_VIEWER_QUERY } from '../DdlViewer/DATA_CONTEXT_DDL_VIEWER_QUERY.js';
import style from '../DdlViewer/DDLViewerTabPanel.module.css';
import { MENU_DDL_VIEWER_FOOTER } from '../DdlViewer/MENU_DDL_VIEWER_FOOTER.js';
import { DATA_CONTEXT_FULL_DDL, useFullDdl } from '../DdlViewer/useFullDdl.js';
import { useDdlConnectionDialect } from '../DdlViewer/useDdlConnectionDialect.js';
import { useExtendedDDL } from './useExtendedDDL.js';

export const ExtendedDDLViewerTabPanel: NavNodeTransformViewComponent = observer(function ExtendedDDLViewerTabPanel({ nodeId }) {
  const styles = useS(style);
  const menu = useMenu({ menu: MENU_DDL_VIEWER_FOOTER });
  const { node } = useNode(nodeId);
  const fullDdl = useFullDdl(nodeId);

  const extendedDDlData = useExtendedDDL(nodeId);

  const dialect = useDdlConnectionDialect(nodeId);
  const sqlDialect = useSqlDialectExtension(dialect);
  const extensions = useCodemirrorExtensions();

  if (sqlDialect) {
    extensions.set(...sqlDialect);
  }

  useDataContextLink(menu.context, (context, id) => {
    context.set(DATA_CONTEXT_NAV_NODE, node, id);
    context.set(DATA_CONTEXT_DDL_VIEWER_NODE, nodeId, id);
    context.set(DATA_CONTEXT_DDL_VIEWER_QUERY, extendedDDlData, id);
    context.set(DATA_CONTEXT_FULL_DDL, fullDdl, id);
  });

  return (
    <div className={s(styles, { wrapper: true })}>
      <SQLCodeEditor className={s(styles, { sqlCodeEditorLoader: true })} value={extendedDDlData ?? ''} extensions={extensions} readonly />
      <MenuBar className={s(styles, { menuBar: true })} menu={menu} />
    </div>
  );
});
