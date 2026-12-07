/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import {
  navigationNode,
  type NavigationIdentityRead,
  type NavigationIdentityResolution,
  type NavigationNodeRef,
  type NavigationPartitionKey,
} from '@cloudbeaver/core-navigation-tree';
import { NAV_NODE_TYPE_RM_PROJECT, NAV_NODE_TYPE_RM_RESOURCE, resourceManagerNavigationUri } from '@cloudbeaver/core-resource-manager';

export function resolveResourceManagerNavigation(
  read: NavigationIdentityRead,
  root: NavigationNodeRef,
  provider: NavigationNodeRef,
  projectPartition: (projectId: string) => NavigationPartitionKey | null,
): NavigationIdentityResolution | null {
  const locate = (node: NavigationIdentityRead['node']) => {
    if (node.uri === provider.uri && node.projectId === null && node.nodeType === 'rm') {
      return provider;
    }

    if (node.projectId === null) {
      return null;
    }

    const partition = projectPartition(node.projectId);
    const projectUri = resourceManagerNavigationUri(node.projectId);

    if (!partition) {
      return null;
    }

    if (node.nodeType === NAV_NODE_TYPE_RM_PROJECT && node.uri === projectUri) {
      return navigationNode(partition, node.uri);
    }

    if (node.nodeType !== NAV_NODE_TYPE_RM_RESOURCE || !node.uri.startsWith(`${projectUri}/`)) {
      return null;
    }

    const path = node.uri.slice(projectUri.length + 1);

    return path.split('/').every(segment => segment && segment !== '.' && segment !== '..' && !/%(?!25|2F)/.test(segment))
      ? navigationNode(partition, node.uri)
      : null;
  };

  const belongsTo = (child: NavigationNodeRef, parent: NavigationNodeRef) => {
    if (child === provider) {
      return parent === root;
    }

    return (
      parent.uri === child.uri.slice(0, child.uri.lastIndexOf('/')) &&
      (parent === provider || parent.partition.projectId === child.partition.projectId)
    );
  };

  const node = locate(read.node);

  if (!node) {
    return null;
  }

  const children = [];

  for (const child of read.children) {
    const ref = locate(child);

    if (!ref || !belongsTo(ref, node)) {
      return null;
    }

    children.push(ref);
  }

  const ancestors = [];
  let child = node;

  for (const ancestor of read.ancestors ?? []) {
    const ref = ancestor.uri === root.uri && ancestor.projectId === null ? root : locate(ancestor);

    if (!ref || !belongsTo(child, ref)) {
      return null;
    }

    ancestors.push(ref);
    child = ref;
  }

  if (read.ancestors !== null && child !== provider && child !== root) {
    return null;
  }

  return { node, children, ancestors };
}
