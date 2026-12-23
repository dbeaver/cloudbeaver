/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
export function getPlatformIconId(path: string): string {
  // Diagram export resolves SVG references with querySelector, so IDs must be valid CSS identifiers.
  return 'dbv-' + path.replace(/[._/]/g, char => '_' + char.charCodeAt(0));
}
