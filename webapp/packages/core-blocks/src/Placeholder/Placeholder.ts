/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { createElement, Fragment } from 'react';
import { type useAutoLoad, useAutoLoadWith } from '../Loader/useAutoLoad.js';
import { usePlaceholder, usePlaceholderWithAutoLoad } from './usePlaceholder.js';
import type { PlaceholderContainer, PlaceholderElement } from './PlaceholderContainer.js';

type Props<T extends Record<string, any>> = T & {
  container: PlaceholderContainer<T>;
  elements?: PlaceholderElement<T>[];
  empty?: React.ReactNode;
};

function createPlaceholder(useElements: typeof usePlaceholder) {
  return observer(function Placeholder<T extends Record<string, any>>({
    container,
    elements: extraElements,
    empty,
    ...rest
  }: Props<T>): React.JSX.Element {
    const elements = useElements({ container, extraElements, props: rest as any as T });

    if (elements.length === 0 && empty) {
      return createElement(Fragment, null, empty);
    }

    return createElement(
      Fragment,
      null,
      elements.map(({ id, component: Component }) => createElement(Component, { key: id, ...(rest as any as T) })),
    );
  });
}

export const Placeholder = createPlaceholder(usePlaceholder);

export function createPlaceholderWithExpiry(sessionExpiry: Parameters<typeof useAutoLoadWith>[0]): typeof Placeholder {
  const useBoundAutoLoad: typeof useAutoLoad = (...args) => useAutoLoadWith(sessionExpiry, ...args);

  return createPlaceholder(function useBoundPlaceholder(options) {
    return usePlaceholderWithAutoLoad(options, useBoundAutoLoad);
  });
}
