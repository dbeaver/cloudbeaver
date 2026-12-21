/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useEffectApplicationSessionOwner } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import type { SqlGenerationRequests, SqlGeneratorCatalog } from '@cloudbeaver/plugin-sql-generator';
import type { NavNodeTransformViewComponent } from '@cloudbeaver/plugin-navigation-tree';

import { createDDLViewerTabPanel } from './DDLViewerTabPanel.js';
import { type DdlExpirySource, useBoundDdlEntityQuery } from './useDdlEntityQuery.js';

export function bindDDLViewerTabPanel(
  application: NonNullable<ReturnType<typeof useEffectApplicationSessionOwner>>,
  expiry: DdlExpirySource,
  generators: { requests: SqlGenerationRequests; catalog: SqlGeneratorCatalog },
): NavNodeTransformViewComponent {
  const BoundPanel = createDDLViewerTabPanel(function useBoundQuery(nodeId, fullDdl) {
    return useBoundDdlEntityQuery(nodeId, fullDdl, expiry, generators.requests, generators.catalog);
  });

  return function BoundDDLViewerTabPanel(props) {
    return useEffectApplicationSessionOwner() === application ? <BoundPanel {...props} /> : null;
  };
}
