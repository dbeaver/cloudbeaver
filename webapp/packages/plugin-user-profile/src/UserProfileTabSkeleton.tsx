/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { ColoredContainer, Container, Group, Translate } from '@cloudbeaver/core-blocks';
import { Skeleton } from '@dbeaver/ui-kit';

export interface IUserProfileTabSkeletonProps {
  actions?: number;
  fields?: number;
  inline?: boolean;
  search?: boolean;
  columns?: number;
}

export function UserProfileTabSkeleton({ actions = 0, fields = 0, inline, search, columns = 0 }: IUserProfileTabSkeletonProps): React.JSX.Element {
  return (
    <ColoredContainer role="status" parent compact vertical noWrap gap>
      <span className="tw:sr-only">
        <Translate token="ui_processing_loading" />
      </span>
      {actions > 0 && (
        <Group box keepSize>
          <div className="tw:flex tw:items-center tw:gap-3 tw:h-10 tw:px-2">
            {Array.from({ length: actions }, (_, i) => (
              <Skeleton key={i} className="tw:h-5 tw:w-20" />
            ))}
          </div>
        </Group>
      )}
      {search && <Skeleton className="tw:h-8 tw:w-full tw:max-w-sm tw:shrink-0" />}
      {fields > 0 && (
        <Container medium gap aria-hidden="true" inert>
          <Group className="tw:min-w-0" form gap>
            <div className={inline ? 'tw:flex tw:flex-wrap tw:gap-6' : 'tw:flex tw:flex-col tw:gap-4'}>
              {Array.from({ length: fields }, (_, i) => (
                <div key={i} className="tw:flex tw:min-w-0 tw:flex-1 tw:flex-col tw:gap-2">
                  <Skeleton className="tw:my-[5px] tw:h-4 tw:w-20" />
                  <Skeleton className="tw:h-8" />
                </div>
              ))}
            </div>
          </Group>
        </Container>
      )}
      {columns > 0 && (
        <div className="tw:grid tw:gap-5 tw:p-3" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
          {Array.from({ length: columns * 5 }, (_, i) => (
            <Skeleton key={i} className="tw:h-4 tw:w-3/4" />
          ))}
        </div>
      )}
    </ColoredContainer>
  );
}
