/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ThemeType } from '@cloudbeaver/core-theming';
import { svgToDataUri } from '@cloudbeaver/core-utils';

export type IconUrls = Record<ThemeType, string>;

// Desktop's icon palette, including the legacy accent shades used by data types.
const palette = [
  ['#71717A', '#CCCCCC'],
  ['#B7B1AD', '#8F8985'],
  ['#3387C5', '#4489BF', '#338ECC', '#338BC9', '#3388C6'],
  ['#14B8A6', '#51B5A6'],
  ['#ED8000', '#DC8B4A'],
  ['#4FA143', '#62A858'],
  ['#B778F4', '#B284E3'],
  ['#F44D20', '#E17A60'],
  ['#FFFFFF', '#434349', '#FFF', 'WHITE'],
] as const;

const colors = new Map<string, Record<ThemeType, string>>();

for (const [light, dark, ...aliases] of palette) {
  for (const source of [light, ...aliases]) {
    colors.set(source, { light, dark });
  }
}

export function colorizePlatformIcon(source: string): IconUrls | undefined {
  const svg = new DOMParser().parseFromString(source, 'image/svg+xml').documentElement;

  if (svg.localName !== 'svg') {
    return undefined;
  }

  const light = colorize(svg.cloneNode(true) as Element, 'light');
  const dark = colorize(svg, 'dark');

  return light && dark ? { light, dark } : undefined;
}

function colorize(root: Element, theme: ThemeType): string | undefined {
  let hasForeground = false;

  function replaceColor(color: string): string {
    const replacement = colors.get(color.trim().toUpperCase());

    if (!replacement) {
      return color;
    }

    hasForeground ||= replacement.light !== '#FFFFFF';

    return replacement[theme];
  }

  function replaceStyles(style: string): string {
    return style.replace(
      /(?<![\w-])(fill|stroke)\s*:\s*(#[\da-f]{6}|#[\da-f]{3}|white)(?=\s*(?:;|}|!important|$))/gi,
      (_, property: string, color: string) => property + ':' + replaceColor(color),
    );
  }

  for (const element of [root, ...root.querySelectorAll('[fill], [stroke], [style], style')]) {
    if (element.closest('mask')) {
      continue;
    }

    for (const attribute of ['fill', 'stroke']) {
      const color = element.getAttribute(attribute);

      if (color) {
        element.setAttribute(attribute, replaceColor(color));
      }
    }

    const style = element.getAttribute('style');

    if (style) {
      element.setAttribute('style', replaceStyles(style));
    }

    if (element.localName === 'style' && element.textContent) {
      element.textContent = replaceStyles(element.textContent);
    }
  }

  // White alone is also common in vendor artwork.
  return hasForeground ? svgToDataUri(new XMLSerializer().serializeToString(root)) : undefined;
}
