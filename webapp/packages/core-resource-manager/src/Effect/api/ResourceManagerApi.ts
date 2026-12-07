/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import {
  createResource,
  deleteResource,
  getResourceList,
  moveResource,
  readResource,
  setResourceProperty,
  writeResourceContent,
} from '@cloudbeaver/core-sdk/effect/resource-manager';
import { Context, Layer } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';

export class ResourceManagerApi extends Context.Service<ResourceManagerApi>()('cloudbeaver/ResourceManagerApi', {
  make: GraphQLClient.make(
    GraphQLGroup.make(getResourceList, readResource, moveResource, createResource, deleteResource, writeResourceContent, setResourceProperty),
  ),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
