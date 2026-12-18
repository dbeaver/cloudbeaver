/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Container, Field } from '@cloudbeaver/core-blocks';
import { Skeleton } from '@dbeaver/ui-kit';

export function UserProfileFieldsSkeleton({ count = 4 }: { count?: number }): React.JSX.Element {
  return (
    <Container wrap gap>
      {Array.from({ length: count }, (_, i) => (
        <Field key={i} tiny fill>
          <Skeleton className="tw:mt-1 tw:mb-3.5 tw:h-4 tw:w-24 tw:max-w-full" />
          <Skeleton className="tw:h-8" />
        </Field>
      ))}
    </Container>
  );
}
