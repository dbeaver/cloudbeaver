/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

export * from './Resource/ResourceKeys.js';
export * from './Resource/CachedResourceIncludes.js';
export {
  CACHED_RESOURCE_DEFAULT_PAGE_OFFSET,
  CACHED_RESOURCE_DEFAULT_PAGE_LIMIT,
  CachedResourceOffsetPageKey,
  CachedResourceOffsetPageListKey,
  CachedResourceOffsetPageTargetKey,
  getNextPageOffset,
  isOffsetPageInRange,
  isOffsetPageOutdated,
  type ICachedResourceOffsetPageOptions,
} from './Resource/CachedResourceOffsetPageKeys.js';
export * from './Resource/CachedTreeResource/ICachedTreeMoveData.js';
export * from './Resource/ResourceAlias.js';
export * from './Resource/ResourceAliases.js';
export * from './Resource/ResourceError.js';
export * from './Resource/ResourceKey.js';
export * from './Resource/ResourceKeyAlias.js';
export * from './Resource/ResourceKeyList.js';
export * from './Resource/ResourceKeyListAlias.js';
export * from './Resource/ResourceKeyUtils.js';
export { ResourceLogger } from './Resource/ResourceLogger.js';
