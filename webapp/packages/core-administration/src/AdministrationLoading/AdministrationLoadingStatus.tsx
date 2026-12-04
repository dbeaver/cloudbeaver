/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { PropsWithChildren } from 'react';

import { Translate } from '@cloudbeaver/core-blocks';

export function AdministrationLoadingStatus({ children, className }: PropsWithChildren<{ className?: string }>): React.JSX.Element {
  return (
    <div className={className} role="status">
      <span className="tw:sr-only">
        <Translate token="ui_processing_loading" />
      </span>
      {children}
    </div>
  );
}
