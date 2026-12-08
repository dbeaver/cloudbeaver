/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { createElement } from 'react';

import { FolderExplorerContext, type IFolderExplorerContext } from './FolderExplorerContext.js';

interface Props {
  state: IFolderExplorerContext;
}

export const FolderExplorer = observer<React.PropsWithChildren<Props>>(function FolderExplorer({ state, children }) {
  return createElement(FolderExplorerContext.Provider, { value: state }, children);
});
