/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { Window } from 'happy-dom';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { PLATFORM_ICON_CSS_PREFIX } from '@cloudbeaver/core-utils/platform-icons';

function readTheme(window: Window, file: string) {
  const sheet = new window.CSSStyleSheet();
  const colors = new Map<string, string>();
  const prefix = 'ColorDefinition#org-jkiss-dbeaver-ui-icons-';

  sheet.replaceSync(readFileSync(file, 'utf8'));

  for (const rule of sheet.cssRules) {
    if (rule instanceof window.CSSStyleRule && rule.selectorText.startsWith(prefix)) {
      colors.set(rule.selectorText.slice(prefix.length), rule.style.color);
    }
  }

  return colors;
}

export function readPlatformIconPalette(window: Window, home: string): { roleByColor: Map<string, string>; css: string } | undefined {
  const ui = path.join(home, 'dbeaver/plugins/org.jkiss.dbeaver.ui');
  const registry = path.join(ui, 'plugin.xml');
  const light = path.join(ui, 'css/e4-dbeaver-widgets.css');
  const dark = path.join(ui, 'css/e4-dark-dbeaver-widgets.css');

  if (![registry, light, dark].every(file => existsSync(file))) {
    return undefined;
  }

  const document = new window.DOMParser().parseFromString(readFileSync(registry, 'utf8'), 'application/xml');
  const roleByColor = new Map<string, string>();
  const lightColors = readTheme(window, light);
  const darkColors = readTheme(window, dark);
  const prefix = 'org.jkiss.dbeaver.ui.icons.';

  // Desktop registers legacy shades as additional .source.* entries for the same role.
  for (const definition of document.querySelectorAll(`colorDefinition[id^="${prefix}"][id*=".source"]`)) {
    const role = definition.id.slice(prefix.length).split('.')[0]!;
    const rgb = definition.getAttribute('value')?.split(',').map(Number);

    if (rgb?.length === 3 && lightColors.has(role) && darkColors.has(role)) {
      const hex = rgb.map(value => value.toString(16).padStart(2, '0')).join('');
      roleByColor.set('#' + hex, role);
    }
  }

  function declarations(colors: Map<string, string>) {
    return Array.from(colors, ([role, color]) => `${PLATFORM_ICON_CSS_PREFIX}${role}:${color};`).join('');
  }

  return {
    roleByColor,
    css: `@layer base{.theme-light{${declarations(lightColors)}}.theme-dark{${declarations(darkColors)}}}`,
  };
}
