/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { compare, gte, parse } from 'semver';

import { injectable } from '@cloudbeaver/core-di';
import { ServerConfigResource } from '@cloudbeaver/core-root';

import { readFrontendVersion, shortenVersion } from './readFrontendVersion.js';

export interface IProductVersion {
  frontendVersion: string;
  backendVersion: string;
}

@injectable(() => [ServerConfigResource])
export class VersionService {
  get current(): string {
    return readFrontendVersion(true);
  }

  constructor(private readonly serverConfigResource: ServerConfigResource) {}

  getProductVersion(short = false): IProductVersion {
    const frontendVersion = readFrontendVersion(short);
    const backendVersion = this.serverConfigResource.data?.version || '';

    return {
      frontendVersion,
      backendVersion: short ? shortenVersion(backendVersion) : backendVersion,
    };
  }

  greaterOrEqual(v1: string, v2: string): boolean {
    return gte(v1, v2);
  }

  parseVersion(version: string): ReturnType<typeof parse> {
    return parse(version);
  }

  compareVersions(v1: string, v2: string): number {
    return compare(v1, v2);
  }
}
