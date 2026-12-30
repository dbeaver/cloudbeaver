/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { GlobalConstants } from './GlobalConstants.js';
import { isValidUrl } from './isValidUrl.js';

export const PLATFORM_ICON_CSS_PREFIX = '--dbv-icon-';

export function getPlatformIconId(path: string): string {
  // Diagram export resolves SVG references with querySelector, so IDs must be valid CSS identifiers.
  return 'dbv-' + path.replace(/[._/]/g, char => '_' + char.charCodeAt(0));
}

export function resolveIcon(icon?: string | null): { url: string; href?: string } {
  if (!icon) {
    return { url: '' };
  }

  const url = isValidUrl(icon) || icon.startsWith(GlobalConstants.serviceURI + '/') ? icon : GlobalConstants.absoluteUrl(icon);

  return { url, href: getPlatformIcon(url) };
}

function getPlatformIcon(url: string): string | undefined {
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
