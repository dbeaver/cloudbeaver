/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import {
  CachedResourceParamKey,
  CachedTreeChildrenKey,
  type ICachedResourceMetadata,
  type ResourceAliases,
  type ResourceKey,
  type ResourceLogger,
  ResourceMetadata,
  ResourceKeyUtils,
  ResourceUseTracker,
} from '@cloudbeaver/core-resource';
import { getPathParents, uuid } from '@cloudbeaver/core-utils';

import type { ResourceManagerInventory } from '../domain/ResourceManagerInventory.js';

export class ResourceManagerUseTracker extends ResourceUseTracker<string, ICachedResourceMetadata> {
  private readonly pendingUses = new Map<string, ResourceKey<string>>();

  constructor(
    logger: ResourceLogger,
    aliases: ResourceAliases<string>,
    private readonly owner: () => ResourceManagerInventory | null,
  ) {
    super(
      logger,
      aliases,
      new ResourceMetadata(
        aliases,
        () => ({ loaded: false, outdated: true, loading: false, includes: [], outdatedIncludes: [], exception: null, dependencies: [] }),
        (first, second) => first === second,
        key => key,
      ),
    );
  }

  override get isResourceInUse(): boolean {
    return this.owner()?.isInUse() === true || this.pendingUses.size > 0;
  }

  override isInUse(param: ResourceKey<string>): boolean {
    const owner = this.owner();

    return !!owner && ResourceKeyUtils.some(this.aliases.transformToKey(param), path => owner.isInUse(path));
  }

  override hasUseId(id: string): boolean {
    return this.owner()?.hasUse(id) === true || this.pendingUses.has(id);
  }

  override use(param: ResourceKey<string>, id = uuid()): string {
    const owner = this.owner();

    if (owner) {
      owner.use(id, this.coveredPaths(param));
    } else {
      this.pendingUses.set(id, param);
    }

    this.onUse.execute({ id, param, isInUse: true });

    return id;
  }

  override free(param: ResourceKey<string>, id: string): void {
    this.pendingUses.delete(id);
    this.owner()?.free(id);
    this.onUse.execute({ id, param, isInUse: false });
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
