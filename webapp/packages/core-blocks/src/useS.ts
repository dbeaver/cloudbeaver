/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react';

import { useEffectApplicationSessionOwner } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import type { BaseStyles, ComponentStyle, Style, ThemeSelector, ThemeService } from '@cloudbeaver/core-theming';

import { SContextReact } from './SContext.js';

type ThemedStyles = Promise<undefined | BaseStyles | BaseStyles[]>;

type StyleTheme = Pick<ThemeService, 'mapStyles' | 'getThemeSnapshot' | 'subscribeTheme'>;
export const StyleThemeContext = createContext<{
  readonly application: NonNullable<ReturnType<typeof useEffectApplicationSessionOwner>>;
  readonly theme: StyleTheme;
} | null>(null);

const stylesCache = new WeakMap<StyleTheme, WeakMap<ThemeSelector, Map<string, ThemedStyles>>>();
const subscribeEmpty = () => () => {};
const emptyTheme = () => undefined;

interface IStyleSelection {
  readonly inputs: readonly Style[];
  readonly staticStyles: BaseStyles[];
  readonly themedStyles: ThemeSelector[];
}

interface IStyleSnapshot {
  readonly selection: IStyleSelection;
  readonly theme: StyleTheme;
  readonly themeId: string;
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

export function useStyleTheme(): StyleTheme | undefined {
  const binding = useContext(StyleThemeContext);
  const application = useEffectApplicationSessionOwner();

  // this service not required, in some cases we don't have services initialized and need to show basic UI
  return binding && binding.application === application ? binding.theme : undefined;
}

export function useThemeSnapshot(): ReturnType<StyleTheme['getThemeSnapshot']> {
  const theme = useStyleTheme();
  const read = theme?.getThemeSnapshot ?? emptyTheme;

  return useSyncExternalStore(theme?.subscribeTheme ?? subscribeEmpty, read, read);
}

export function useSWithTheme<T extends ComponentStyle[]>(themeService: StyleTheme | undefined, ...componentStyles: [...T]): ExtractStyles<T> {
  // todo do you understand that we store ALL STYLES in each component that uses this hook?

  const context = useContext(SContextReact);
  const filteredStyles = themeService
    ? // @ts-ignore
      themeService.mapStyles(componentStyles.flat(Infinity).filter(Boolean) as Style[], context)
    : (componentStyles.flat(Infinity).filter(Boolean) as Style[]);

  const [selectStyles] = useState(createStyleSelector);
  const selection = selectStyles(filteredStyles);
  const theme = selection.themedStyles.length ? themeService : undefined;
  const read = theme?.getThemeSnapshot ?? emptyTheme;
  const themeId = useSyncExternalStore(theme?.subscribeTheme ?? subscribeEmpty, read, read)?.id;
  const [snapshot, setSnapshot] = useState<IStyleSnapshot | null>(null);

  useEffect(() => {
    if (!theme || themeId === undefined) {
      return;
    }

    let active = true;
    const { staticStyles, themedStyles } = selection;
    void Promise.all(themedStyles.map(style => loadStyles(theme, themeId, style))).then(
      styles => {
        if (active) {
          const loadedStyles = [staticStyles, styles].flat(Infinity).filter(Boolean) as BaseStyles[];
          setSnapshot({ selection, theme, themeId, loadedStyles });
        }
      },
      error => {
        if (active) {
          console.error(error);
        }
      },
    );

    return () => {
      active = false;
    };
  }, [selection, theme, themeId]);

  const loadedStyles =
    snapshot?.selection === selection && snapshot.theme === theme && snapshot.themeId === themeId ? snapshot.loadedStyles : selection.staticStyles;

  const styles = useMemo(() => combineStyles(loadedStyles), [loadedStyles]);

  return styles as ExtractStyles<T>; // todo this method is called in each rerender
}

function createStyleSelector() {
  let previous: IStyleSelection | undefined;

  return (inputs: Style[]) => {
    const cached = previous;

    if (cached && cached.inputs.length === inputs.length && inputs.every((style, index) => style === cached.inputs[index])) {
      return cached;
    }

    previous = selectStyles(inputs);

    return previous;
  };
}

function selectStyles(inputs: Style[]): IStyleSelection {
  return {
    inputs,
    staticStyles: inputs.filter(style => typeof style === 'object'),
    themedStyles: inputs.filter(style => typeof style === 'function'),
  };
}

function loadStyles(theme: StyleTheme, id: string, style: ThemeSelector): ThemedStyles {
  let selectors = stylesCache.get(theme);

  if (!selectors) {
    selectors = new WeakMap();
    stylesCache.set(theme, selectors);
  }

  let loads = selectors.get(style);

  if (!loads) {
    loads = new Map();
    selectors.set(style, loads);
  }

  let pending = loads.get(id);

  if (!pending) {
    pending = Promise.resolve().then(() => style(id));
    loads.set(id, pending);
    void pending.catch(() => loads.delete(id));
  }

  return pending;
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
