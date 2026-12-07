/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { NavigationReadDenied, type NavigationNodeRef } from '@cloudbeaver/core-navigation-tree';
import { Effect } from 'effect';

import type { IdentityCompatibilitySources } from '../identity/IdentityActivation.js';

export function admitNavigationChildren(
  sources: IdentityCompatibilitySources,
  isCurrent: () => boolean,
  node: NavigationNodeRef,
): Effect.Effect<() => void, NavigationReadDenied> {
  const { projectId, connectionId } = node.partition;
  const connection = projectId !== null && connectionId !== null ? { projectId, connectionId } : null;
  const confirm = () => {
    if (!isCurrent()) {
      throw new NavigationReadDenied({ nodePath: node.uri, reason: 'Interrupted' });
    }

    if (!sources.auth.authenticated) {
      throw new NavigationReadDenied({ nodePath: node.uri, reason: 'AuthenticationRequired' });
    }
  };

  const confirmConnection = () => {
    confirm();

    if (connection && !sources.connectionResource.get(connection)?.connected) {
      throw new NavigationReadDenied({ nodePath: node.uri, reason: 'ConnectionRequired' });
    }
  };

  return Effect.tryPromise({
    try: async signal => {
      signal.throwIfAborted();

      if (!isCurrent()) {
        throw new NavigationReadDenied({ nodePath: node.uri, reason: 'Interrupted' });
      }

      await sources.userResource.load();
      signal.throwIfAborted();
      confirm();

      const admitted = await sources.navTreeResource.admitVerifiedListing(node);
      signal.throwIfAborted();
      confirm();

      if (!admitted) {
        throw new NavigationReadDenied({ nodePath: node.uri, reason: 'Interrupted' });
      }

      if (connection) {
        await sources.connectionResource.load(connection);
        signal.throwIfAborted();
      }

      confirmConnection();

      return confirmConnection;
    },
    catch: cause =>
      cause instanceof NavigationReadDenied ? cause : new NavigationReadDenied({ nodePath: node.uri, reason: 'PrerequisiteFailed', cause }),
  });
}
