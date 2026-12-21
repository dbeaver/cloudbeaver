/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createElement, type ComponentProps } from 'react';

import { useBoundShellTheme } from '@cloudbeaver/core-app';
import { BoundTopAppBar, Placeholder } from '@cloudbeaver/core-blocks';
import { useEffectApplicationSessionOwner } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';

import type { PublicTopNavBar } from './PublicTopNavBar.js';
import { createTopNavBar, TopNavBar } from './TopNavBar.js';
import type { TopNavService } from './TopNavService.js';

type BoundProps = ComponentProps<typeof TopNavBar> & { theme: NonNullable<ReturnType<typeof useBoundShellTheme>> };

function createBoundTopNavBar(ContentPlaceholder: typeof Placeholder): React.FC<BoundProps> {
  return createTopNavBar<BoundProps>(
    ({ theme }) => theme,
    ({ theme }, className, children) => createElement(BoundTopAppBar, { theme, className }, children),
    ContentPlaceholder,
  );
}

const BoundTopNavBar = createBoundTopNavBar(Placeholder);

export function bindPublicTopNavBar(
  application: NonNullable<ReturnType<typeof useEffectApplicationSessionOwner>>,
  container: TopNavService['placeholder'],
  ContentPlaceholder: typeof Placeholder = Placeholder,
): typeof PublicTopNavBar {
  const BoundBar = ContentPlaceholder === Placeholder ? BoundTopNavBar : createBoundTopNavBar(ContentPlaceholder);

  return function BoundPublicTopNavBar(props) {
    const owner = useEffectApplicationSessionOwner();
    const theme = useBoundShellTheme();

    if (owner !== application) {
      return null;
    }

    return theme
      ? createElement(BoundBar, { className: props.className, container, theme })
      : createElement(TopNavBar, { className: props.className, container });
  };
}
