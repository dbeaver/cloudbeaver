/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { RESOURCES_NODE_PATH } from '../../RESOURCES_NODE_PATH.js';

export function resourceManagerNavigationUri(projectId: string, path = ''): string {
  const segments = [projectId, ...path.split('/').filter(Boolean)];

  return `${RESOURCES_NODE_PATH}/${segments.map(segment => segment.replaceAll('%', '%25').replaceAll('/', '%2F')).join('/')}`;
}
