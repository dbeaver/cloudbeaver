/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Skeleton } from '@dbeaver/ui-kit';
import type { Meta } from '@storybook/react-vite';

const meta = {
  component: Skeleton,
} satisfies Meta<typeof Skeleton>;

export default meta;

export function Placeholder(): React.JSX.Element {
  return (
    <div className="tw:flex tw:max-w-xl tw:flex-col tw:gap-4">
      <div className="tw:flex tw:justify-between">
        <Skeleton className="tw:h-6 tw:w-40" />
        <Skeleton className="tw:h-8 tw:w-24" />
      </div>
      <Skeleton className="tw:h-40 tw:w-full" />
    </div>
  );
}
