/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useContext, useEffect, useMemo, useState } from 'react';

import { useService } from '@cloudbeaver/core-di';
import { type BaseStyles, type ComponentStyle, type Style, type ThemeSelector, ThemeService } from '@cloudbeaver/core-theming';
import { MetadataMap } from '@cloudbeaver/core-utils';

import { SContextReact } from './SContextReact.js';
import { useExecutor } from './useExecutor.js';

const stylesCache = new MetadataMap<string, Map<ThemeSelector<any>, Promise<undefined | BaseStyles | BaseStyles[]>>>(() => new Map());

type Intersect<T> = (T extends any ? (x: T) => 0 : never) extends (x: infer R) => 0
  ? R extends Record<string, string>
    ? BaseStyles<R>
    : never
  : never;

type ExtractStyles<T extends ComponentStyle[]> = Intersect<
  T extends (infer U)[]
    ? U extends BaseStyles
      ? U
      : U extends (theme: string) => Promise<infer A>
        ? A extends BaseStyles
          ? A
          : never
        : never
    : never
>;

/**
 * Changes styles depending on theme
 *
 * @param componentStyles styles array
 */
export function useS<T extends ComponentStyle[]>(...componentStyles: [...T]): ExtractStyles<T> {
  // todo do you understand that we store ALL STYLES in each component that uses this hook?

  const context = useContext(SContextReact);
  let themeService: ThemeService | undefined;

  try {
    // this service not required, in some cases we don't have services initialized and need to show basic UI
    // oxlint-disable-next-line react-hooks/rules-of-hooks
    themeService = useService(ThemeService);
  } catch {
    themeService = undefined;
  }

  const [currentThemeId, setCurrentThemeId] = useState(() => themeService?.themeId);
  const filteredStyles = themeService
    ? // @ts-ignore
      themeService.mapStyles(componentStyles.flat(Infinity).filter(Boolean) as Style[], context)
    : (componentStyles.flat(Infinity).filter(Boolean) as Style[]);

  const trackTheme = filteredStyles.some(style => typeof style === 'function');

  useExecutor({
    executor: themeService?.onChange,
    handlers: [
      function updateThemeId(theme) {
        if (currentThemeId !== themeService?.themeId && trackTheme) {
          setCurrentThemeId(theme.id);
        }
      },
    ],
  });

  return useResolvedStyles(filteredStyles, currentThemeId) as ExtractStyles<T>;
}

function useResolvedStyles(styles: Style[], themeId: string | undefined): BaseStyles {
  const loaders = styles.filter(style => typeof style === 'function');
  const staticStyles = styles.filter(style => typeof style === 'object');
  const [loaded, setLoaded] = useState<{ themeId: string; loaders: ThemeSelector[]; styles: BaseStyles[] }>();
  const current = loaded?.themeId === themeId && loaded !== undefined && sameLoaders(loaded.loaders, loaders) ? loaded : undefined;

  useEffect(() => {
    if (themeId === undefined || loaders.length === 0 || current) {
      return;
    }

    const cache = stylesCache.get(themeId);
    const promises = loaders.map(loader => {
      let promise = cache.get(loader);

      if (!promise) {
        promise = loader(themeId);
        cache.set(loader, promise);
      }

      return promise;
    });

    let active = true;
    Promise.all(promises).then(resolved => {
      if (active) {
        setLoaded({ themeId, loaders, styles: resolved.flat().filter(style => style !== undefined) });
      }
    });

    return () => {
      active = false;
    };
  }, [themeId, loaders, current]);

  return useMemo(() => combineStyles(current ? [...staticStyles, ...current.styles] : staticStyles), [current, staticStyles]);
}

function sameLoaders(previous: ThemeSelector[], next: ThemeSelector[]): boolean {
  return previous.length === next.length && next.every((loader, index) => loader === previous[index]);
}

export function combineStyles(styles: BaseStyles[]): BaseStyles {
  const combined: BaseStyles = {};

  for (const style of styles) {
    for (const [key, value] of Object.entries(style)) {
      combined[key] = [combined[key] || '', value].join(' ').trim();
    }
  }

  return combined;
}
