/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { AdministrationLoadingStatus, AdministrationSkeleton } from '@cloudbeaver/core-administration';
import { Card, CardHeader, Container } from '@cloudbeaver/core-blocks';

export function ServerConfigurationSecuritySkeleton(): React.JSX.Element {
  return (
    <AdministrationLoadingStatus className="tw:shrink-0">
      <Container aria-hidden="true" wrap gap grid medium keepSize>
        <Card className="tw:gap-6 tw:p-6">
          {[0, 1, 2].map(row => (
            <div key={row} className="tw:flex tw:gap-3">
              <AdministrationSkeleton className="tw:h-6 tw:w-11 tw:rounded-full" />
              <div className="tw:flex tw:flex-1 tw:flex-col tw:gap-4">
                <AdministrationSkeleton className="tw:h-4 tw:w-1/2" />
                <AdministrationSkeleton className="tw:h-3 tw:w-5/6" />
              </div>
            </div>
          ))}
        </Card>
        <Card>
          <CardHeader>
            <AdministrationSkeleton className="tw:my-1 tw:h-4 tw:w-32" />
          </CardHeader>
          <div className="tw:p-6">
            <AdministrationSkeleton className="tw:h-8" />
          </div>
        </Card>
      </Container>
    </AdministrationLoadingStatus>
  );
}
