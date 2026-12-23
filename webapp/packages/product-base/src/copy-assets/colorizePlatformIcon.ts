/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { Window } from 'happy-dom';

import { PLATFORM_ICON_CSS_PREFIX } from '@cloudbeaver/core-utils/platform-icons';

const iconRoles = new Map([
  ['#71717a', 'default'],
  ['#b7b1ad', 'secondary'],
  ['#3387c5', 'accent'],
  ['#338ecc', 'accent'],
  ['#338bc9', 'accent'],
  ['#3388c6', 'accent'],
  ['#14b8a6', 'tip'],
  ['#ed8000', 'attention'],
  ['#4fa143', 'positive'],
  ['#b778f4', 'important'],
  ['#f44d20', 'danger'],
  ['#ffffff', 'background'],
]);

function normalizePaint(value: string): string {
  const color = value.trim().toLowerCase();

  if (color === 'white') {
    return '#ffffff';
  }

  return color.replace(/^#([a-f0-9])([a-f0-9])([a-f0-9])$/, '#$1$1$2$2$3$3');
}

export function colorizePlatformIcon(window: Window, svgSource: string, id: string): string | undefined {
  const document = new window.DOMParser().parseFromString(svgSource, 'image/svg+xml');
  const root = document.documentElement;

  if (root?.localName !== 'svg' || !root.hasAttribute('viewBox')) {
    return undefined;
  }

  const symbol = document.createElementNS(root.namespaceURI, 'symbol');
  symbol.id = id;
  symbol.setAttribute('viewBox', root.getAttribute('viewBox')!);

  for (const attribute of ['fill', 'stroke', 'style']) {
    const value = root.getAttribute(attribute);

    if (value) {
      symbol.setAttribute(attribute, value);
    }
  }

  symbol.append(...root.childNodes);
  let hasThemeColor = false;

  for (const element of [symbol, ...symbol.querySelectorAll('*')]) {
    // Only inline graphics. External resources, scripts and global styles stay on the server.
    if (!/^(symbol|path|g|defs|rect|circle|ellipse|line|polygon|polyline|clipPath|mask|title)$/.test(element.localName)) {
      return undefined;
    }

    for (const { name, value } of Array.from(element.attributes)) {
      if (!value) {
        continue;
      }

      if (/^on|href$/i.test(name) || /url\(\s*[^#]/i.test(value)) {
        return undefined;
      }

      if (name === 'id' && element !== symbol) {
        element.id = id + '-' + value;
      } else if (value.includes('url(#')) {
        element.setAttribute(name, value.replaceAll('url(#', 'url(#' + id + '-'));
      }
    }

    if (element.closest('mask')) {
      continue;
    }

    for (const property of ['fill', 'stroke'] as const) {
      const style = element instanceof window.SVGElement && element.style.getPropertyValue(property);
      const value = style || element.getAttribute(property);
      const role = value && iconRoles.get(normalizePaint(value));

      if (role) {
        hasThemeColor = true;
        const token = `var(${PLATFORM_ICON_CSS_PREFIX}${role})`;

        if (style && element instanceof window.SVGElement) {
          element.style.setProperty(property, token);
        } else {
          element.setAttribute(property, token);
        }
      }
    }
  }

  return hasThemeColor ? new window.XMLSerializer().serializeToString(symbol) : undefined;
}
