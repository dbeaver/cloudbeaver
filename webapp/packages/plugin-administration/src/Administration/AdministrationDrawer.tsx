/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useDeferredValue } from 'react';

import { Loader } from '@cloudbeaver/core-blocks';
import { TabList } from '@cloudbeaver/core-ui';
import { Skeleton, SkeletonGroup } from '@dbeaver/ui-kit';

export function AdministrationDrawer({ children }: React.PropsWithChildren): React.ReactElement {
  // Keep the current menu visible while newly available items load.
  const items = useDeferredValue(children);

  return (
    <TabList aria-label="Administration items" data-dialog-persistent-element vertical>
      <Loader
        suspense
        fallback={
          <SkeletonGroup className="tw:flex tw:flex-col tw:gap-2 tw:p-2">
            {Array.from({ length: 6 }, (_, index) => (
              <Skeleton key={index} className="tw:h-8" />
            ))}
          </SkeletonGroup>
        }
      >
        {items}
      </Loader>
    </TabList>
  );
}
