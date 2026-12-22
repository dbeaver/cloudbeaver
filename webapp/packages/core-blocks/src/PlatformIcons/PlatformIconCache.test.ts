/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { isThemeablePlatformIcon, PlatformIconCache } from './PlatformIconCache.js';

const folder = '/cb/api/images/platform:/plugin/org.jkiss.dbeaver.model/icons/tree/folder.svg';

function svgResponse(body: string) {
  return new Response(body, { headers: { 'Content-Type': 'image/svg+xml; charset=utf-8' } });
}

function decode(url: string) {
  return atob(url.split(',')[1]!);
}

describe('Platform icons', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('only themes Desktop icons from the application image endpoint', () => {
    vi.stubGlobal('_ROOT_URI_', '/cb');
    expect(isThemeablePlatformIcon(folder)).toBe(true);
    expect(isThemeablePlatformIcon('/cb/api/images/platform:/plugin/com.dbeaver.model/icons/tree/dataset.svg')).toBe(true);
    expect(isThemeablePlatformIcon('/cb/api/images/platform:/plugin/org.jkiss.dbeaver.model/icons/types/number.png')).toBe(true);
    expect(isThemeablePlatformIcon('/cb/icons/folder.svg')).toBe(false);
    expect(isThemeablePlatformIcon('https://example.org' + folder)).toBe(false);
    expect(isThemeablePlatformIcon('/cb/api/images/platform:/plugin/org.jkiss.dbeaver.ext.mysql/icons/mysql_icon.svg')).toBe(false);
    expect(isThemeablePlatformIcon('/cb/api/images/platform:/plugin/org.jkiss.dbeaver.ext.mysql/icons/mysql_logo.png')).toBe(false);
    expect(isThemeablePlatformIcon('/cb/api/images/platform:/plugin/other.plugin/icons/tree/folder.svg')).toBe(false);
  });

  it('loads once for simultaneous requests and preserves unrelated colors and SVG references', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        svgResponse(
          '<?xml version="1.0"?><svg><path fill="white" stroke="#71717a"/><path style="fill:#338ECC;stroke:#123456" mask="url(#fff)" opacity=".15"/></svg>',
        ),
      );

    vi.stubGlobal('fetch', fetch);
    const cache = new PlatformIconCache();
    const [first, second] = await Promise.all([cache.get(folder), cache.get(folder)]);

    expect(decode(first.light)).toContain('stroke="#71717A"');
    expect(decode(first.light)).toContain('fill:#3387C5');
    expect(decode(second.dark)).toContain('fill="#434349" stroke="#CCCCCC"');
    expect(decode(second.dark)).toContain('fill:#4489BF;stroke:#123456" mask="url(#fff)" opacity=".15"');
    expect(decode(second.dark).match(/<\?xml/g)).toHaveLength(1);
    expect(await cache.get(folder)).toBe(first);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('uses the response type for legacy PNG requests and keeps real PNG images intact', async () => {
    const url = folder.replace('.svg', '.png');
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(svgResponse('<svg><path fill="#338BC9" stroke="#fff"/></svg>'))
        .mockResolvedValueOnce(new Response('', { headers: { 'Content-Type': 'image/png' } })),
    );

    const themed = await new PlatformIconCache().get(url);
    expect(decode(themed.dark)).toContain('fill="#4489BF" stroke="#434349"');
    expect(await new PlatformIconCache().get(url)).toEqual({ light: url, dark: url });
  });

  it('keeps white masks intact and does not treat a vendor logo with white details as a themed icon', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(svgResponse('<svg><mask id="cutout" fill="white"><path fill="#fff"/></mask><path fill="#F44D20"/></svg>'))
        .mockResolvedValueOnce(svgResponse('<svg><path fill="#DC150B"/><path fill="white"/></svg>')),
    );

    const cache = new PlatformIconCache();
    const overlay = await cache.get(folder);
    const logo = '/cb/api/images/platform:/plugin/org.jkiss.dbeaver.ext.tidblake/icons/tidb-small.svg';

    expect(decode(overlay.dark)).toContain('<mask id="cutout" fill="white"><path fill="#fff"/></mask>');
    expect(decode(overlay.dark)).toContain('fill="#E17A60"');
    expect(await cache.get(logo)).toEqual({ light: logo, dark: logo });
  });

  it('falls back to the original URL on errors and permits a retry', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(new Response(null, { status: 503 }))
        .mockResolvedValueOnce(svgResponse('<svg><path fill="#4FA143"/></svg>')),
    );

    const cache = new PlatformIconCache();
    expect(await cache.get(folder)).toEqual({ light: folder, dark: folder });
    expect(decode((await cache.get(folder)).dark)).toContain('#62A858');
  });
});
