/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Container, Group } from '@cloudbeaver/core-blocks';
import { clsx, Skeleton } from '@dbeaver/ui-kit';

export function UserProfileTableSkeleton({ layout }: { layout: 'searchableTable' | 'selectableTable' }): React.JSX.Element {
  const selectable = layout === 'selectableTable';

  return (
    <>
      {!selectable && (
        <Container keepSize>
          <Skeleton className="tw:h-8 tw:max-w-sm" />
        </Container>
      )}
      <Group medium={selectable} keepSize={selectable} box hideOverflow>
        <div className="tw:min-w-0">
          {Array.from({ length: 6 }, (_, row) => (
            <div
              key={row}
              className={clsx(
                'tw:grid tw:items-center tw:border-b tw:border-(--theme-background)',
                selectable
                  ? 'tw:h-[46px] tw:first:h-[54px] tw:grid-cols-[60px_repeat(4,minmax(105px,1fr))]'
                  : 'tw:h-11 tw:grid-cols-[15rem_minmax(10rem,1fr)_11.25rem_minmax(10rem,1fr)]',
              )}
            >
              {selectable && <Skeleton className="tw:ml-4 tw:size-4" />}
              {[0, 1, 2, 3].map(column => (
                <Skeleton key={column} className={(row + column) % 2 ? 'tw:ml-3 tw:h-3 tw:w-2/3' : 'tw:ml-3 tw:h-3 tw:w-1/2'} />
              ))}
            </div>
          ))}
        </div>
      </Group>
    </>
  );
}
