/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { GlobalConstants } from '@cloudbeaver/core-utils';

import { colorizePlatformIcon, type IconUrls } from './colorizePlatformIcon.js';

function originalIconUrls(url: string): IconUrls {
  return { light: url, dark: url };
}

export function isThemeablePlatformIcon(url: string): boolean {
  const prefix = GlobalConstants.absoluteUrl('platform:/plugin') + '/';

  if (!url.startsWith(prefix)) {
    return false;
  }

  const path = url.slice(prefix.length);

  if (path === 'org.jkiss.dbeaver.model/icons/connection/database_icon.svg') {
    return true;
  }

  return (
    /^(?:org\.jkiss\.dbeaver|com\.dbeaver)\.[\w.-]+\/icons\/[\w./-]+\.(svg|png)$/i.test(path) &&
    !/(?:logo|icon)[^/]*$/i.test(path) &&
    !path.includes('..')
  );
}

export class PlatformIconCache {
  private readonly icons = new Map<string, Promise<IconUrls>>();

  get(url: string): Promise<IconUrls> {
    let icon = this.icons.get(url);

    if (!icon) {
      icon = this.load(url).catch(() => {
        this.icons.delete(url);
        return originalIconUrls(url);
      });

      this.icons.set(url, icon);
    }

    return icon;
  }

  private async load(url: string): Promise<IconUrls> {
    const response = await fetch(url);

    if (!response.ok) {
      throw new Error(response.statusText);
    }

    // The images servlet can return an SVG for a legacy PNG path.
    if (response.headers.get('content-type')?.split(';')[0] !== 'image/svg+xml') {
      return originalIconUrls(url);
    }

    return colorizePlatformIcon(await response.text()) ?? originalIconUrls(url);
  }
}
