/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { ColoredContainer, Container, Group, Translate } from '@cloudbeaver/core-blocks';
import { Skeleton } from '@dbeaver/ui-kit';

export function UserProfileTabSkeleton(): React.JSX.Element {
  return (
    <ColoredContainer role="status" parent compact vertical noWrap>
      <span className="tw:sr-only">
        <Translate token="ui_processing_loading" />
      </span>
      <Container medium gap aria-hidden="true" inert>
        <Group className="tw:min-w-0" form gap>
          <div className="tw:flex tw:flex-wrap tw:gap-6">
            {[0, 1].map(field => (
              <div key={field} className="tw:flex tw:flex-[1_1_140px] tw:min-w-0 tw:flex-col tw:gap-2">
                <Skeleton className="tw:my-[5px] tw:h-4 tw:w-20" />
                <Skeleton className="tw:h-8" />
              </div>
            ))}
          </div>
        </Group>
      </Container>
    </ColoredContainer>
  );
}
