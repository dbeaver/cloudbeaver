/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ThemeType } from '@cloudbeaver/core-theming';
import { svgToDataUri } from '@cloudbeaver/core-utils';

const accent = 'light-dark(#3387C5, #4489BF)';
const background = 'light-dark(#FFFFFF, #434349)';
const paints = new Map([
  ['#71717A', 'light-dark(#71717A, #CCCCCC)'],
  ['#B7B1AD', 'light-dark(#B7B1AD, #8F8985)'],
  ['#3387C5', accent],
  ['#338ECC', accent],
  ['#338BC9', accent],
  ['#3388C6', accent],
  ['#14B8A6', 'light-dark(#14B8A6, #51B5A6)'],
  ['#ED8000', 'light-dark(#ED8000, #DC8B4A)'],
  ['#4FA143', 'light-dark(#4FA143, #62A858)'],
  ['#B778F4', 'light-dark(#B778F4, #B284E3)'],
  ['#F44D20', 'light-dark(#F44D20, #E17A60)'],
  ['#FFFFFF', background],
  ['#FFF', background],
  ['WHITE', background],
]);

export function getSchemeTargetId(scheme: ThemeType): string {
  return 'cb-' + scheme;
}

export function colorizePlatformIcon(source: string): string | undefined {
  const document = new DOMParser().parseFromString(source, 'image/svg+xml');
  const root = document.documentElement;

  if (root.localName !== 'svg') {
    return undefined;
  }

  let hasForeground = false;

  function replaceColor(color: string): string {
    const replacement = paints.get(color.trim().toUpperCase());

    if (!replacement) {
      return color;
    }

    hasForeground ||= replacement !== background;

    return replacement;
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
  if (!hasForeground) {
    return undefined;
  }

  // SVG <image> in Firefox and canvas exports cannot rely on the embedding element's color scheme.
  const style = document.createElementNS(root.namespaceURI, 'style');
  style.textContent = ':root{color-scheme:light dark}';

  for (const scheme of ['light', 'dark'] as const) {
    const target = document.createElementNS(root.namespaceURI, 'g');
    target.id = getSchemeTargetId(scheme);
    root.appendChild(target);
    style.textContent += `:root:has(> #${target.id}:target){color-scheme:only ${scheme}}`;
  }

  root.appendChild(style);

  return svgToDataUri(new XMLSerializer().serializeToString(root));
}
