/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { PropsWithChildren, ReactNode } from 'react';

import { Loader, LoaderFallbackContext } from '@cloudbeaver/core-blocks';

import { AdministrationFormSkeleton } from './AdministrationFormSkeleton.js';
import { AdministrationSkeleton } from './AdministrationSkeleton.js';
import { AdministrationSpinnerScope } from './AdministrationSpinnerScope.js';
import { AdministrationTableSkeleton } from './AdministrationTableSkeleton.js';

const fallbacks = {
  block: <AdministrationFormSkeleton />,
  table: <AdministrationTableSkeleton />,
  inline: <AdministrationSkeleton className="tw:h-8 tw:w-24" />,
};

export function AdministrationFormLoading({ children, fallback }: PropsWithChildren<{ fallback?: ReactNode }>): React.JSX.Element {
  return (
    <LoaderFallbackContext.Provider value={fallback ? { ...fallbacks, block: fallback } : fallbacks}>
      <AdministrationSpinnerScope>
        <Loader suspense>{children}</Loader>
      </AdministrationSpinnerScope>
    </LoaderFallbackContext.Provider>
  );
}
