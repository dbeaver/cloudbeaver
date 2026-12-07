/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ComponentProps } from 'react';

import { useBoundShellTheme } from '@cloudbeaver/core-app';
import { BoundTopAppBar, Placeholder } from '@cloudbeaver/core-blocks';
import { type IServiceProvider, useCurrentServiceProvider } from '@cloudbeaver/core-di';

import type { PublicTopNavBar } from './PublicTopNavBar.js';
import { createTopNavBar, TopNavBar } from './TopNavBar.js';
import type { TopNavService } from './TopNavService.js';

type BoundProps = ComponentProps<typeof TopNavBar> & { theme: NonNullable<ReturnType<typeof useBoundShellTheme>> };

function createBoundTopNavBar(ContentPlaceholder: typeof Placeholder): React.FC<BoundProps> {
  return createTopNavBar<BoundProps>(
    ({ theme }) => theme,
    ({ theme }, className, children) => (
      <BoundTopAppBar theme={theme} className={className}>
        {children}
      </BoundTopAppBar>
    ),
    ContentPlaceholder,
  );
}

const BoundTopNavBar = createBoundTopNavBar(Placeholder);

export function bindPublicTopNavBar(
  provider: IServiceProvider,
  container: TopNavService['placeholder'],
  Fallback: typeof PublicTopNavBar,
  ContentPlaceholder: typeof Placeholder = Placeholder,
): typeof PublicTopNavBar {
  const BoundBar = ContentPlaceholder === Placeholder ? BoundTopNavBar : createBoundTopNavBar(ContentPlaceholder);

  return function BoundPublicTopNavBar(props) {
    const currentProvider = useCurrentServiceProvider();
    const theme = useBoundShellTheme();

    if (currentProvider !== provider) {
      return <Fallback {...props} />;
    }

    return theme ? (
      <BoundBar className={props.className} container={container} theme={theme} />
    ) : (
      <TopNavBar className={props.className} container={container} />
    );
  };
}
