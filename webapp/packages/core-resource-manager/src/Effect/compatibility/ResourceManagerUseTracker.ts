/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { CachedResourceParamKey, CachedTreeChildrenKey, type ResourceAliases, type ResourceKey, ResourceKeyUtils } from '@cloudbeaver/core-resource';
import { getPathParents, uuid } from '@cloudbeaver/core-utils';

import type { ResourceManagerInventory } from '../domain/ResourceManagerInventory.js';

export class ResourceManagerUseTracker {
  private readonly pendingUses = new Map<string, ResourceKey<string>>();

  constructor(
    private readonly aliases: ResourceAliases<string>,
    private readonly owner: () => ResourceManagerInventory | null,
  ) {}

  hasUseId(id: string): boolean {
    return this.owner()?.hasUse(id) === true || this.pendingUses.has(id);
  }

  use(param: ResourceKey<string>, id = uuid()): string {
    const owner = this.owner();

    if (owner) {
      owner.use(id, this.coveredPaths(param));
    } else {
      this.pendingUses.set(id, param);
    }

    return id;
  }

  free(_param: ResourceKey<string>, id: string): void {
    this.pendingUses.delete(id);
    this.owner()?.free(id);
  }

  acceptPending(owner: ResourceManagerInventory): void {
    for (const [id, param] of this.pendingUses) {
      owner.use(id, this.coveredPaths(param));
    }

    this.pendingUses.clear();
  }

  private coveredPaths(param: ResourceKey<string>): string[] {
    const child = this.aliases.isAlias(param, CachedTreeChildrenKey);
    const paths = param === CachedResourceParamKey ? [] : ResourceKeyUtils.toArray(this.aliases.transformToKey(param));

    return [...(child ? [child.options.path] : []), ...paths.flatMap(path => [path, ...getPathParents(path)])];
  }
}
