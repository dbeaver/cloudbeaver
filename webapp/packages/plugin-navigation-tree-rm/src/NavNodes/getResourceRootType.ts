/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ProjectInfo, ProjectInfoResourceType } from '@cloudbeaver/core-projects';
import { RESOURCES_NODE_PATH } from '@cloudbeaver/core-resource-manager';
import { createPath } from '@cloudbeaver/core-utils';

export function getResourceRootType(project: ProjectInfo, nodeId: string): ProjectInfoResourceType | undefined {
  return project.resourceTypes.find(type => type.rootFolder && nodeId === createPath(RESOURCES_NODE_PATH, project.id, type.rootFolder));
}
