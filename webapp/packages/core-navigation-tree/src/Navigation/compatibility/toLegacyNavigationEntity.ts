/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { NavNode } from '../../NodesManager/EntityTypes.js';
import type { NavigationEntity } from '../state/NavigationSnapshot.js';
import { toLegacyNavigationNodeInfo } from './toLegacyNavigationNodeInfo.js';

export function toLegacyNavigationEntity(entity: NavigationEntity | null | undefined): NavNode | undefined {
  if (!entity?.base) {
    return undefined;
  }

  const { base, details, filter, parent, fullName } = entity;
  const node = toLegacyNavigationNodeInfo({ ...base.value, nodeDetails: details?.value, filter: filter?.value });

  return { ...node, objectFeatures: node.object?.features ?? [], parentId: parent?.value?.uri, fullName: fullName?.value ?? undefined };
}
