/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type NavNodeInfoFragment, ObjectPropertyLength } from '@cloudbeaver/core-sdk';
import type { NavNodeInfo, NavNodeProperties } from '@cloudbeaver/core-sdk/effect/navigation';
import type { NavigationObjectRow } from '../domain/NavigationRead.js';
import type { DBObject } from '../../NodesManager/EntityTypes.js';

const propertyLength = {
  LONG: ObjectPropertyLength.Long,
  MEDIUM: ObjectPropertyLength.Medium,
  MULTILINE: ObjectPropertyLength.Multiline,
  SHORT: ObjectPropertyLength.Short,
  TINY: ObjectPropertyLength.Tiny,
} as const;

function toLegacyProperty(property: NavNodeProperties) {
  return {
    ...property,
    id: property.id ?? undefined,
    category: property.category ?? undefined,
    dataType: property.dataType ?? undefined,
    description: property.description ?? undefined,
    displayName: property.displayName ?? undefined,
    length: propertyLength[property.length],
    features: property.features.slice(),
  };
}

export function toLegacyDatabaseObject({ uri, databaseObject }: NavigationObjectRow): DBObject {
  return {
    uri,
    object: databaseObject
      ? {
          type: databaseObject.type ?? undefined,
          features: databaseObject.features?.slice(),
          properties: databaseObject.properties?.flatMap(property => (property === null ? [] : [toLegacyProperty(property)])),
        }
      : undefined,
  };
}

export function toLegacyNavigationNodeInfo(node: NavNodeInfo): NavNodeInfoFragment {
  return {
    uri: node.uri,
    name: node.name ?? undefined,
    plainName: node.plainName ?? undefined,
    description: node.description ?? undefined,
    hasChildren: node.hasChildren,
    nodeType: node.nodeType ?? undefined,
    icon: node.icon ?? undefined,
    folder: node.folder,
    inline: node.inline,
    navigable: node.navigable,
    filtered: node.filtered,
    features: node.features?.slice(),
    projectId: node.projectId ?? undefined,
    objectId: node.objectId ?? undefined,
    object: node.object ? { features: node.object.features?.slice() } : undefined,
    ...(node.nodeDetails !== undefined && {
      nodeDetails: node.nodeDetails?.map(toLegacyProperty),
    }),
    ...(node.filter !== undefined && {
      filter: node.filter ? { include: node.filter.include?.slice(), exclude: node.filter.exclude?.slice() } : undefined,
    }),
  };
}
