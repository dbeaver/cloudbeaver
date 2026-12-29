/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { s, useS } from '@cloudbeaver/core-blocks';
import { MenuBar, MenuBarGroupStyles, MenuBarItemStyles, MenuBarStyles } from '@cloudbeaver/core-ui';
import { useCaptureViewContext, useMenu } from '@cloudbeaver/core-view';

import { DATA_CONTEXT_NOTEBOOK, type INotebookContext } from './DATA_CONTEXT_NOTEBOOK.js';
import { MENU_NOTEBOOK_FOOTER } from './MENU_NOTEBOOK_FOOTER.js';
import style from './NotebookPanel.module.css';

export const NotebookFooter = observer(function NotebookFooter(props: INotebookContext) {
  const styles = useS(style, MenuBarStyles, MenuBarItemStyles, MenuBarGroupStyles);
  const menu = useMenu({ menu: MENU_NOTEBOOK_FOOTER });

  useCaptureViewContext((context, id) => {
    context.set(DATA_CONTEXT_NOTEBOOK, props, id);
  });

  return <MenuBar className={s(styles, { footer: true, floating: true, withLabel: true })} menu={menu} compact={false} />;
});
