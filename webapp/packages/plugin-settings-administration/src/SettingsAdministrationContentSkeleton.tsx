/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { AdministrationLoadingStatus, AdministrationSkeleton } from '@cloudbeaver/core-administration';
import { Container, Group } from '@cloudbeaver/core-blocks';

export function SettingsAdministrationContentSkeleton(): React.JSX.Element {
  return (
    <AdministrationLoadingStatus className="tw:flex tw:min-h-0 tw:flex-1">
      <Container aria-hidden="true" gap overflow noWrap inert>
        <Group className="tw:h-full tw:w-60" vertical box keepSize hideOverflow>
          <div className="tw:flex tw:flex-col tw:gap-5 tw:p-4">
            <AdministrationSkeleton className="tw:h-3 tw:w-3/4" />
            <AdministrationSkeleton className="tw:h-3 tw:w-1/2" />
            <AdministrationSkeleton className="tw:h-3 tw:w-2/3" />
            <AdministrationSkeleton className="tw:h-3 tw:w-1/2" />
          </div>
        </Group>
        <Container className="tw:h-full" overflow vertical gap compact noWrap>
          <Container keepSize>
            <AdministrationSkeleton className="tw:h-8 tw:max-w-sm" />
          </Container>
          <Group hideOverflow>
            <div className="tw:flex tw:flex-col tw:gap-6">
              <AdministrationSkeleton className="tw:h-5 tw:w-1/3" />
              {[0, 1, 2].map(row => (
                <div key={row} className="tw:flex tw:flex-col tw:gap-2">
                  <AdministrationSkeleton className="tw:h-3 tw:w-2/3" />
                  <AdministrationSkeleton className="tw:h-8 tw:w-full tw:max-w-sm" />
                </div>
              ))}
            </div>
          </Group>
        </Container>
      </Container>
    </AdministrationLoadingStatus>
  );
}
