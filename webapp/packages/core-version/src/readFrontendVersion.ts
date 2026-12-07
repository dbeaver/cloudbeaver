/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { GlobalConstants } from '@cloudbeaver/core-utils';

const VERSION_REGEX = /(\d+\.\d+\.\d+)/;

export function shortenVersion(version: string): string {
  return VERSION_REGEX.exec(version)?.[1] ?? version;
}

export function readFrontendVersion(short = false): string {
  const version = GlobalConstants.version || '';

  return short ? shortenVersion(version) : version;
}
