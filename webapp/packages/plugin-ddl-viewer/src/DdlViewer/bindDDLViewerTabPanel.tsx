/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type IServiceProvider, useCurrentServiceProvider } from '@cloudbeaver/core-di';
import type { NavNodeTransformViewComponent } from '@cloudbeaver/plugin-navigation-tree';

import { createDDLViewerTabPanel, DDLViewerTabPanel } from './DDLViewerTabPanel.js';
import { type DdlExpirySource, useBoundDdlEntityQuery } from './useDdlEntityQuery.js';

export function bindDDLViewerTabPanel(provider: IServiceProvider, expiry: DdlExpirySource): NavNodeTransformViewComponent {
  const BoundPanel = createDDLViewerTabPanel(function useBoundQuery(nodeId, fullDdl) {
    return useBoundDdlEntityQuery(nodeId, fullDdl, expiry);
  });

  return function BoundDDLViewerTabPanel(props) {
    const currentProvider = useCurrentServiceProvider();

    return currentProvider === provider ? <BoundPanel {...props} /> : <DDLViewerTabPanel {...props} />;
  };
}
