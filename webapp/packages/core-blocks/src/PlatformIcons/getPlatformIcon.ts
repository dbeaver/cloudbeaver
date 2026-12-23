/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { GlobalConstants, isValidUrl } from '@cloudbeaver/core-utils';
import { getPlatformIconId } from '@cloudbeaver/core-utils/platform-icons';

export function resolveIcon(icon?: string | null): { url: string; href?: string } {
  if (!icon) {
    return { url: '' };
  }

  const url = isValidUrl(icon) || icon.startsWith(GlobalConstants.serviceURI + '/') ? icon : GlobalConstants.absoluteUrl(icon);

  return { url, href: getPlatformIcon(url) };
}

export function getPlatformIcon(url: string): string | undefined {
  const prefix = GlobalConstants.absoluteUrl('platform:/plugin') + '/';

  if (!url.startsWith(prefix)) {
    return undefined;
  }

  const path = url.slice(prefix.length);
  const stem = path.replace(/\.(svg|png)$/, '');

  if (stem === path) {
    return undefined;
  }

  // An extensionless symbol also serves legacy PNG paths when Desktop has no PNG.
  return findSymbol(path) ?? findSymbol(stem);
}

function findSymbol(path: string): string | undefined {
  const id = getPlatformIconId(path);

  return document.getElementById(id)?.localName === 'symbol' ? '#' + id : undefined;
}
