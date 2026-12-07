/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import {
  getNavNodeFullName,
  getNodeParents,
  navDeleteNodes,
  navMoveTo,
  navNodeChildren,
  navNodeObjectChildren,
  navNodeObjectInfo,
  navNodeInfo,
  navRefreshNode,
  navRenameNode,
  navSetFolderFilter,
} from '@cloudbeaver/core-sdk/effect/navigation';
import { Context, Layer } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';

export class NavigationApi extends Context.Service<NavigationApi>()('cloudbeaver/NavigationApi', {
  make: GraphQLClient.make(
    GraphQLGroup.make(
      navNodeChildren,
      navNodeObjectChildren,
      navNodeObjectInfo,
      navNodeInfo,
      getNodeParents,
      getNavNodeFullName,
      navRefreshNode,
      navRenameNode,
      navMoveTo,
      navDeleteNodes,
      navSetFolderFilter,
    ),
  ),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
