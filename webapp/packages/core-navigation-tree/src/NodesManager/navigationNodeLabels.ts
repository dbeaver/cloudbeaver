/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { NavNode } from './EntityTypes.js';

export const ROOT_NODE_PATH = 'node://';

export function getNodeDisplayName(node: NavNode): string {
  return node.name ?? node.uri;
}

export function getNodePlainName(node: NavNode): string {
  return node.plainName ?? getNodeDisplayName(node);
}
