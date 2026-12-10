/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap } from '@cloudbeaver/core-di';
import { ENodeFeature, NavNodeInfoResource } from '@cloudbeaver/core-navigation-tree';
import { NavNodeViewService } from '@cloudbeaver/plugin-navigation-tree';

import { importLazyComponent } from '@cloudbeaver/core-blocks';

const NavNodeMetadataPanel = importLazyComponent(() => import('./NavNodeMetadataPanel.js').then(m => m.NavNodeMetadataPanel));
const NavNodeMetadataTab = importLazyComponent(() => import('./NavNodeMetadataTab.js').then(m => m.NavNodeMetadataTab));

const navNodeMetadataId = 'object-viewer://metadata';

export class NavNodeMetadataViewBootstrap extends Bootstrap {
  static readonly inject = [NavNodeViewService, NavNodeInfoResource] as const;

  constructor(
    private readonly navNodeViewService: NavNodeViewService,
    private readonly navNodeInfoResource: NavNodeInfoResource,
  ) {
    super();
  }

  override register(): void {
    this.navNodeViewService.addTransform({
      order: 1,
      tab: (nodeId, folderId) => {
        if (folderId.startsWith(navNodeMetadataId)) {
          return NavNodeMetadataTab;
        }

        return undefined;
      },
      panel: (nodeId, folderId) => {
        if (folderId.startsWith(navNodeMetadataId)) {
          return NavNodeMetadataPanel;
        }

        return undefined;
      },
      transformer: (nodeId, children) => {
        const node = this.navNodeInfoResource.get(nodeId);
        const isDatabaseObject = node?.features?.includes(ENodeFeature.item) || node?.features?.includes(ENodeFeature.container);

        if (!isDatabaseObject) {
          return children;
        }

        return [navNodeMetadataId, ...(children || [])];
      },
    });
  }
}
