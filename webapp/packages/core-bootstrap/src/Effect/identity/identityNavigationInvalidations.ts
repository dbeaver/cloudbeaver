/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { connectionNavigationPartition } from '@cloudbeaver/core-connections';
import {
  navigationNode,
  navigationPartition,
  type NavigationInvalidation,
  type NavigationPartitionKey,
  NODE_DATASOURCES_SEGMENT,
} from '@cloudbeaver/core-navigation-tree';
import { getProjectNodeId, type ProjectIncarnations } from '@cloudbeaver/core-projects';
import { ServerEventId } from '@cloudbeaver/core-root';
import type { Context } from 'effect';

import type { IdentityActivationImpact } from './IdentityActivation.js';

export function identityNavigationInvalidations(
  impact: IdentityActivationImpact,
  projects: Context.Service.Shape<typeof ProjectIncarnations>,
  session: NavigationPartitionKey,
): readonly NavigationInvalidation[] {
  switch (impact._tag) {
    case 'ProjectRetired':
      return [
        { _tag: 'ClosePartition', partition: navigationPartition({ ...impact.retirement.project, connectionId: null, connectionIncarnation: null }) },
      ];
    case 'ConnectionRetired':
      return [{ _tag: 'ClosePartition', partition: connectionNavigationPartition(impact.retirement.connection) }];
    case 'ConnectionFoldersChanged': {
      const { event } = impact;
      const project = projects.lookup(event.projectId);

      if (!project) {
        return [];
      }

      const partition = navigationPartition({ ...project, connectionId: null, connectionIncarnation: null });
      const projectUri = getProjectNodeId(project.projectId);
      const datasourceUri = `${projectUri}/${NODE_DATASOURCES_SEGMENT}`;

      if (
        event.id === ServerEventId.CbDatasourceFolderUpdated ||
        !event.nodePaths.every(uri => uri.startsWith(`${datasourceUri}/`) && uri.length > datasourceUri.length + 1 && !uri.endsWith('/'))
      ) {
        return [{ _tag: 'Partition', partition }];
      }

      return [...new Set(event.nodePaths)].flatMap((uri): NavigationInvalidation[] => {
        const node = navigationNode(partition, uri);
        const parentUri = uri.slice(0, uri.lastIndexOf('/'));
        const parent = navigationNode(partition, parentUri === datasourceUri ? projectUri : parentUri);

        if (event.id === ServerEventId.CbDatasourceFolderCreated) {
          return [{ _tag: 'Created', node, parent }];
        }

        return [
          { _tag: 'Remove', node },
          { _tag: 'Parent', parent },
        ];
      });
    }
    case 'ActiveProjectsChanged':
      return [
        {
          _tag: 'ActivePartitions',
          partitions: impact.projectIds.flatMap(projectId => {
            const project = projects.lookup(projectId);
            return project ? [navigationPartition({ ...project, connectionId: null, connectionIncarnation: null })] : [];
          }),
        },
      ];
    case 'IdentityEvidenceChanged':
    case 'DirectoryReconciled':
      return [{ _tag: 'Partition', partition: session }];
  }
}
