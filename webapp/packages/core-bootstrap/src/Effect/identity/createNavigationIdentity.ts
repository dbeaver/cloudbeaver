/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { connectionNavigationPartition, type ConnectionIncarnations } from '@cloudbeaver/core-connections';
import {
  navigationNode,
  navigationPartition,
  NAV_NODE_TYPE_FOLDER,
  ROOT_NODE_PATH,
  type NavigationIdentityProof,
  type NavigationIdentityRead,
  type NavigationIdentityResolution,
  type NavigationNodeRef,
  type NavigationPartitionKey,
} from '@cloudbeaver/core-navigation-tree';
import { NAV_NODE_TYPE_PROJECT, type ProjectIncarnations } from '@cloudbeaver/core-projects';
import { RESOURCES_NODE_PATH } from '@cloudbeaver/core-resource-manager';
import type { NavNodeInfo } from '@cloudbeaver/core-sdk/effect/navigation';
import type { Context } from 'effect';

import { resolveResourceManagerNavigation } from './resolveResourceManagerNavigation.js';

export function createNavigationIdentity(
  projects: Context.Service.Shape<typeof ProjectIncarnations>,
  connections: Context.Service.Shape<typeof ConnectionIncarnations>,
) {
  const session = navigationPartition({
    sessionIncarnation: projects.sessionIncarnation,
    projectId: null,
    projectIncarnation: null,
    connectionId: null,
    connectionIncarnation: null,
  });

  const isCurrentPartition = (partition: NavigationPartitionKey): boolean => {
    if (partition.sessionIncarnation !== session.sessionIncarnation) {
      return false;
    }

    if (partition.projectId === null) {
      return partition.projectIncarnation === null && partition.connectionId === null && partition.connectionIncarnation === null;
    }

    const project = projects.lookup(partition.projectId);

    if (!project || project.projectIncarnation !== partition.projectIncarnation) {
      return false;
    }

    if (partition.connectionId === null) {
      return partition.connectionIncarnation === null;
    }

    return connections.lookup(project, partition.connectionId)?.connectionIncarnation === partition.connectionIncarnation;
  };

  const locateNode = (node: NavNodeInfo): NavigationPartitionKey | null => {
    if (node.uri === ROOT_NODE_PATH && node.projectId === null) {
      return session;
    }

    if (node.projectId === null) {
      return null;
    }

    const project = projects.lookup(node.projectId);

    if (!project) {
      return null;
    }

    const lookup = connections.lookupDatasourceNode(project, node.uri);

    if (lookup._tag === 'Resolved') {
      return node.nodeType === NAV_NODE_TYPE_PROJECT ? null : connectionNavigationPartition(lookup.node.connection);
    }

    return node.nodeType === NAV_NODE_TYPE_PROJECT ? navigationPartition({ ...project, connectionId: null, connectionIncarnation: null }) : null;
  };

  const root = navigationNode(session, ROOT_NODE_PATH);
  const providerRoot = navigationNode(session, RESOURCES_NODE_PATH);
  const projectPartition = (projectId: string): NavigationPartitionKey | null => {
    const project = projects.lookup(projectId);

    return project ? navigationPartition({ ...project, connectionId: null, connectionIncarnation: null }) : null;
  };
  type Located = { readonly ref: NavigationNodeRef; readonly kind: 'Root' | 'Project' | 'Folder' | 'Connection' | 'ResourceRoot' };
  const rootLocated: Located = { ref: root, kind: 'Root' };
  const sameRef = (left: NavigationNodeRef, right: NavigationNodeRef) =>
    left.uri === right.uri &&
    left.partition.sessionIncarnation === right.partition.sessionIncarnation &&
    left.partition.projectId === right.partition.projectId &&
    left.partition.projectIncarnation === right.partition.projectIncarnation &&
    left.partition.connectionId === right.partition.connectionId &&
    left.partition.connectionIncarnation === right.partition.connectionIncarnation;

  const direct = (node: NavNodeInfo): Located | null => {
    const partition = locateNode(node);

    if (partition === null) {
      return null;
    }

    let kind: Located['kind'] = 'Project';

    if (node.uri === ROOT_NODE_PATH) {
      kind = 'Root';
    } else if (partition.connectionId !== null) {
      kind = 'Connection';
    }

    return { ref: navigationNode(partition, node.uri), kind };
  };

  const childOf = (node: NavNodeInfo, parent: Located): Located | null => {
    if (node.uri === ROOT_NODE_PATH) {
      return null;
    }

    const located = direct(node);

    if (parent.kind === 'Root') {
      if (node.uri === providerRoot.uri && node.projectId === null && node.nodeType === 'rm') {
        return { ref: providerRoot, kind: 'ResourceRoot' };
      }

      return located?.kind === 'Project' ? located : null;
    }

    if (parent.kind === 'ResourceRoot') {
      return null;
    }

    if (node.projectId !== parent.ref.partition.projectId || !isCurrentPartition(parent.ref.partition) || node.nodeType === NAV_NODE_TYPE_PROJECT) {
      return null;
    }

    if (parent.kind === 'Connection') {
      return located === null ? { ref: navigationNode(parent.ref.partition, node.uri), kind: 'Connection' } : null;
    }

    if (located !== null) {
      return located.kind === 'Connection' ? located : null;
    }

    return node.nodeType === NAV_NODE_TYPE_FOLDER ? { ref: navigationNode(parent.ref.partition, node.uri), kind: 'Folder' } : null;
  };

  const resolveRead = (read: NavigationIdentityRead, proof: NavigationIdentityProof): NavigationIdentityResolution | null => {
    if (read.node.uri === providerRoot.uri || read.node.uri.startsWith(`${providerRoot.uri}/`)) {
      return resolveResourceManagerNavigation(read, root, providerRoot, projectPartition);
    }

    const resolveChain = (nodes: readonly NavNodeInfo[]): Located[] | null => {
      let parent = rootLocated;
      const resolved: Located[] = [];
      const visited = new Set<string>();

      for (const node of nodes) {
        if (visited.has(node.uri)) {
          return null;
        }

        visited.add(node.uri);
        const located = node.uri === ROOT_NODE_PATH && resolved.length === 0 ? direct(node) : childOf(node, parent);

        if (located === null) {
          return null;
        }

        resolved.push(located);
        parent = located;
      }

      return resolved;
    };

    let node: Located | null;
    let ancestors: readonly NavigationNodeRef[] = [];

    if (read.ancestors !== null) {
      const chain = resolveChain([...read.ancestors].reverse().concat(read.node));

      if (chain === null) {
        return null;
      }

      node = chain[chain.length - 1]!;
      ancestors = chain
        .slice(0, -1)
        .reverse()
        .map(node => node.ref);
    } else {
      node = direct(read.node);

      if (node === null) {
        const accepted = proof(read.node.uri);

        if (accepted === null || accepted.length === 0) {
          return null;
        }

        const rootward = [...accepted].reverse();
        const chain = resolveChain(rootward.map(entry => entry.node));

        if (chain === null || chain.some((node, index) => !sameRef(node.ref, rootward[index]!.ref))) {
          return null;
        }

        const previous = rootward[rootward.length - 1]!.node;

        if (previous.uri !== read.node.uri || previous.projectId !== read.node.projectId || previous.nodeType !== read.node.nodeType) {
          return null;
        }

        node = chain[chain.length - 1]!;
      }
    }

    const children: NavigationNodeRef[] = [];

    for (const child of read.children) {
      const located = childOf(child, node);

      if (located === null || sameRef(located.ref, node.ref) || ancestors.some(ancestor => sameRef(ancestor, located.ref))) {
        return null;
      }

      children.push(located.ref);
    }

    return Object.freeze({ node: node.ref, children: Object.freeze(children), ancestors: Object.freeze(ancestors) });
  };

  return {
    root,
    providerRootFor: (uri: string): NavigationNodeRef | null =>
      uri === providerRoot.uri || uri.startsWith(`${providerRoot.uri}/`) ? providerRoot : null,
    session,
    locateNode,
    resolveRead,
    projectPartition,
    identityRevision: () => `${projects.revision}:${connections.revision}`,
    isCurrentPartition,
  };
}
