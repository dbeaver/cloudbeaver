/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { PropsWithChildren, ReactNode } from 'react';

import { Filter, useTranslate } from '@cloudbeaver/core-blocks';

interface Props extends PropsWithChildren {
  search?: string;
  onSearchChange?: (value: string) => void;
  actions?: ReactNode;
}

export function GrantManagementTableLayout({ search, onSearchChange, actions, children }: Props): React.JSX.Element {
  const translate = useTranslate();

  return (
    <div className="tw:flex-1 tw:flex tw:flex-col tw:gap-2 tw:min-w-0 tw:overflow-auto">
      <div className="tw:flex tw:items-center tw:gap-6" inert={!onSearchChange}>
        <Filter value={search} placeholder={translate('ui_search')} onChange={onSearchChange} disabled={!onSearchChange} />
        {actions}
      </div>
      {children}
    </div>
  );
}
