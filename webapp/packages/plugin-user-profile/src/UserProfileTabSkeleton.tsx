/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { ColoredContainer, Container, Field, Group, GroupTitle, Translate } from '@cloudbeaver/core-blocks';
import { Skeleton } from '@dbeaver/ui-kit';

import { UserProfileFieldsSkeleton } from './UserProfileFieldsSkeleton.js';
import { UserProfileSettingsSkeleton } from './UserProfileSettingsSkeleton.js';
import { UserProfileTableSkeleton } from './UserProfileTableSkeleton.js';

export interface IUserProfileTabSkeletonProps {
  actions?: number;
  layout: 'details' | 'form' | 'settings' | 'searchableTable' | 'selectableTable';
}

export function UserProfileTabSkeleton({ actions = 0, layout }: IUserProfileTabSkeletonProps): React.JSX.Element {
  return (
    <ColoredContainer className={layout === 'form' ? 'tw:max-w-160' : undefined} role="status" parent compact vertical noWrap gap overflow>
      <span className="tw:sr-only">
        <Translate token="ui_processing_loading" />
      </span>
      {actions > 0 && (
        <Container className="tw:h-11 tw:items-center tw:gap-3 tw:overflow-hidden" keepSize noWrap>
          {Array.from({ length: actions }, (_, i) => (
            <Skeleton key={i} className="tw:h-8 tw:w-20 tw:flex-none!" />
          ))}
        </Container>
      )}
      {layout === 'details' && (
        <Container medium gap>
          <Group className="tw:min-w-0" form gap>
            <UserProfileFieldsSkeleton count={3} />
            <UserProfileFieldsSkeleton />
          </Group>
          <Group box medium overflow>
            <GroupTitle aria-hidden="true">
              <Skeleton className="tw:h-5 tw:w-44" />
            </GroupTitle>
            <div className="tw:flex tw:items-center tw:gap-4 tw:px-6 tw:h-[71px]">
              <Skeleton className="tw:size-8" />
              <Skeleton className="tw:h-4 tw:w-1/3" />
              <Skeleton className="tw:ml-auto tw:h-8 tw:w-16" />
            </div>
          </Group>
        </Container>
      )}
      {layout === 'form' && (
        <Group form gap keepSize>
          <GroupTitle aria-hidden="true">
            <Skeleton className="tw:h-5 tw:w-40" />
          </GroupTitle>
          {[0, 1, 2].map(row => (
            <Field key={row} small>
              <Skeleton className="tw:mt-1 tw:mb-3.5 tw:h-4 tw:w-32" />
              <Skeleton className="tw:h-8" />
            </Field>
          ))}
        </Group>
      )}
      {layout === 'settings' && <UserProfileSettingsSkeleton />}
      {(layout === 'searchableTable' || layout === 'selectableTable') && <UserProfileTableSkeleton layout={layout} />}
    </ColoredContainer>
  );
}
