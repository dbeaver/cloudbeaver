/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useContext, useEffect, useMemo, useRef, useState } from 'react';

import { useService } from '@cloudbeaver/core-di';
import { type BaseStyles, type ClassCollection, type ComponentStyle, type Style, type ThemeSelector, ThemeService } from '@cloudbeaver/core-theming';
import { MetadataMap } from '@cloudbeaver/core-utils';

import { SContextReact } from './SContext.js';
import { useExecutor } from './useExecutor.js';

type ThemedStyles = Promise<undefined | BaseStyles | BaseStyles[]>;

const stylesCache = new MetadataMap<string, Map<ThemeSelector<any>, ThemedStyles>>(() => new Map());

interface IStyleSelection {
  readonly themeId: string | undefined;
  readonly inputs: readonly Style[];
  readonly staticStyles: BaseStyles[];
  readonly themedStyles: ThemedStyles[];
}

interface IStyleSnapshot {
  readonly selection: IStyleSelection;
  readonly loadedStyles: BaseStyles[];
}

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
  return useSWithTheme<T>(useStyleTheme(), ...componentStyles);
}

export function useStyleTheme(): ThemeService | undefined {
  try {
    // this service not required, in some cases we don't have services initialized and need to show basic UI
    return useService(ThemeService);
  } catch {
    return undefined;
  }
}

export function useSWithTheme<T extends ComponentStyle[]>(
  themeService: Pick<ThemeService, 'themeId' | 'mapStyles' | 'onChange'> | undefined,
  ...componentStyles: [...T]
): ExtractStyles<T> {
  // todo do you understand that we store ALL STYLES in each component that uses this hook?

  const context = useContext(SContextReact);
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

  const [selectStyles] = useState(createStyleSelector);
  const selection = selectStyles(currentThemeId, filteredStyles);
  const committedSelection = useRef<IStyleSelection | null>(null);
  const [snapshot, setSnapshot] = useState<IStyleSnapshot | null>(null);

  useEffect(() => {
    if (committedSelection.current === selection) {
      return;
    }

    committedSelection.current = selection;
    const { staticStyles, themedStyles } = selection;

    if (themedStyles.length > 0) {
      Promise.all(themedStyles).then(styles => {
        const loadedStyles = [staticStyles, styles].flat(Infinity).filter(Boolean) as BaseStyles[];
        setSnapshot({ selection: committedSelection.current ?? selection, loadedStyles });
      });
    }
  }, [selection]);

  const loadedStyles = snapshot?.selection === selection ? snapshot.loadedStyles : selection.staticStyles;
  const styles = useMemo(() => combineStyles(loadedStyles), [loadedStyles]);

  return styles as ExtractStyles<T>; // todo this method is called in each rerender
}

function createStyleSelector() {
  let previous: IStyleSelection | undefined;

  return (themeId: string | undefined, inputs: Style[]) => {
    const cached = previous;

    if (
      cached &&
      cached.themeId === themeId &&
      cached.inputs.length === inputs.length &&
      inputs.every((style, index) => style === cached.inputs[index])
    ) {
      return cached;
    }

    previous = selectStyles(themeId, inputs);

    return previous;
  };
}

function selectStyles(themeId: string | undefined, inputs: Style[]): IStyleSelection {
  const staticStyles: BaseStyles[] = [];
  const themedStyles: ThemedStyles[] = [];

  for (const style of inputs) {
    let data: ClassCollection<Record<string, string>> | ThemedStyles | undefined;

    if (typeof style === 'object') {
      data = style;
    } else if (themeId !== undefined) {
      if (!stylesCache.get(themeId).has(style)) {
        data = style(themeId);
        stylesCache.get(themeId).set(style, style(themeId));
      } else {
        data = stylesCache.get(themeId).get(style)!;
      }
    }

    if (data instanceof Promise) {
      themedStyles.push(data);
    } else if (data !== undefined) {
      staticStyles.push(data);
    }
  }

  return { themeId, inputs, staticStyles: staticStyles.flat(Infinity), themedStyles };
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
