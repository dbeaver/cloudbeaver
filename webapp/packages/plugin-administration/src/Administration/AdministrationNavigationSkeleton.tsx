/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

export function AdministrationNavigationSkeleton(): React.JSX.Element {
  return (
    <div className="tw:w-60 tw:shrink-0 tw:border-e tw:border-(--theme-background) tw:px-4 tw:pt-6" aria-hidden="true">
      <div className="tw:h-3 tw:w-32 tw:rounded tw:bg-current/10" />
      <div className="tw:mt-5 tw:h-3 tw:w-24 tw:rounded tw:bg-current/10" />
      <div className="tw:mt-5 tw:h-3 tw:w-36 tw:rounded tw:bg-current/10" />
    </div>
  );
}
