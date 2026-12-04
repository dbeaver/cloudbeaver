/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Translate } from '@cloudbeaver/core-blocks';

export function AdministrationContentSkeleton(): React.JSX.Element {
  return (
    <div
      className="tw:flex tw:min-w-0 tw:flex-1 tw:flex-col tw:gap-6 tw:bg-(--theme-sub-secondary) tw:px-8 tw:py-6 tw:max-[720px]:px-4 tw:max-[720px]:py-5"
      role="status"
    >
      <span className="tw:sr-only">
        <Translate token="ui_processing_loading" />
      </span>
      <div className="tw:flex tw:h-[34px] tw:items-center" aria-hidden="true">
        <div className="tw:h-5 tw:w-40 tw:rounded tw:bg-current/10" />
      </div>
      <div className="tw:h-40 tw:w-full tw:max-w-160 tw:rounded tw:bg-current/5" aria-hidden="true" />
    </div>
  );
}
