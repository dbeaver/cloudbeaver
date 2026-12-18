/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Container, Field, Group, GroupTitle } from '@cloudbeaver/core-blocks';
import { Skeleton } from '@dbeaver/ui-kit';

export function UserProfileSettingsSkeleton(): React.JSX.Element {
  return (
    <Container gap overflow noWrap>
      <Group className="tw:h-full tw:w-60" vertical box keepSize hideOverflow>
        <div className="tw:flex tw:flex-col tw:gap-3 tw:px-7 tw:py-1.5">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className={i % 2 ? 'tw:h-3 tw:w-3/4' : 'tw:h-3 tw:w-full'} />
          ))}
        </div>
      </Group>
      <Container className="tw:h-full" overflow vertical gap compact noWrap>
        <Container keepSize>
          <Skeleton className="tw:h-8 tw:max-w-sm" />
        </Container>
        <Group box hideOverflow>
          {Array.from({ length: 2 }, (_, i) => (
            <Group key={i} vertical gap compact>
              <GroupTitle aria-hidden="true">
                <Skeleton className="tw:h-5 tw:w-28 tw:max-w-full" />
              </GroupTitle>
              {[0, 1].map(row => (
                <Field key={row} small keepSize>
                  <Skeleton className="tw:mt-1 tw:mb-3.5 tw:h-4 tw:w-24" />
                  <Skeleton className="tw:h-8" />
                  <Skeleton className="tw:mt-2 tw:mb-1 tw:h-3 tw:w-2/3" />
                </Field>
              ))}
              <div className="tw:flex tw:items-center tw:gap-3 tw:py-3">
                <Skeleton className="tw:size-4" />
                <Skeleton className="tw:h-3 tw:w-1/2" />
              </div>
            </Group>
          ))}
        </Group>
      </Container>
    </Container>
  );
}
