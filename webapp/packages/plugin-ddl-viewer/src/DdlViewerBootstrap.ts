/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { EObjectFeature } from '@cloudbeaver/core-navigation-tree';
import { type NavNodeTransformViewComponent, NavNodeViewService } from '@cloudbeaver/plugin-navigation-tree';

import { DDLViewerFooterService } from './DdlViewer/DDLViewerFooterService.js';
import { NAV_NODE_DDL_ID } from './NAV_NODE_DDL_ID.js';
import { NAV_NODE_EXTENDED_DDL_ID } from './NAV_NODE_EXTENDED_DDL_ID.js';

const DDLViewerTab = importLazyComponent(() => import('./DdlViewer/DDLViewerTab.js').then(m => m.DDLViewerTab));
const DDLViewerTabPanel = importLazyComponent(() => import('./DdlViewer/DDLViewerTabPanel.js').then(m => m.DDLViewerTabPanel));
const ExtendedDDLViewerTabPanel = importLazyComponent(() =>
  import('./ExtendedDDLViewer/ExtendedDDLViewerTabPanel.js').then(m => m.ExtendedDDLViewerTabPanel),
);

@injectable(() => [NavNodeViewService, DDLViewerFooterService])
export class DdlViewerBootstrap extends Bootstrap {
  constructor(
    private readonly navNodeViewService: NavNodeViewService,
    private readonly ddlViewerFooterService: DDLViewerFooterService,
  ) {
    super();
  }

  override register(): void {
    this.registerWithPanel(DDLViewerTabPanel);
  }

  registerWithPanel(panel: NavNodeTransformViewComponent): void {
    this.navNodeViewService.addTransform({
      tab: (nodeId, folderId) => {
        if (folderId.startsWith(NAV_NODE_DDL_ID) || folderId.startsWith(NAV_NODE_EXTENDED_DDL_ID)) {
          return DDLViewerTab;
        }

        return undefined;
      },
      panel: (nodeId, folderId) => {
        if (folderId.startsWith(NAV_NODE_DDL_ID)) {
          return panel;
        }

        if (folderId.startsWith(NAV_NODE_EXTENDED_DDL_ID)) {
          return ExtendedDDLViewerTabPanel;
        }

        return undefined;
      },
      transformer: (nodeId, children, getNode) => {
        const node = getNode(nodeId);
        const ids = [];

        if (node?.objectFeatures.includes(EObjectFeature.script)) {
          ids.push(NAV_NODE_DDL_ID);
        }

        if (node?.objectFeatures.includes(EObjectFeature.scriptExtended)) {
          ids.push(NAV_NODE_EXTENDED_DDL_ID);
        }

        return [...(children || []), ...ids];
      },
    });

    this.ddlViewerFooterService.register();
  }
}
