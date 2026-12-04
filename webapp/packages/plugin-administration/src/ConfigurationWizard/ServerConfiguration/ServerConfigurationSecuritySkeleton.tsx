/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { AdministrationFieldSkeleton, AdministrationLoadingStatus, AdministrationSkeleton } from '@cloudbeaver/core-administration/loading';
import { Card, CardHeader, Container } from '@cloudbeaver/core-blocks';

export function ServerConfigurationSecuritySkeleton(): React.JSX.Element {
  return (
    <AdministrationLoadingStatus>
      <Container wrap gap grid medium keepSize>
        <Card>
          <Container className="tw:flex-col" gap parent>
            <AdministrationFieldSkeleton kind="checkbox" description />
            <AdministrationFieldSkeleton kind="checkbox" description />
            <AdministrationFieldSkeleton kind="checkbox" description />
          </Container>
        </Card>
        <Card>
          <CardHeader>
            <AdministrationSkeleton className="tw:h-4 tw:w-32" />
          </CardHeader>
          <Container maximum gap parent>
            <AdministrationSkeleton className="tw:h-8 tw:w-full tw:max-w-sm" />
          </Container>
        </Card>
      </Container>
    </AdministrationLoadingStatus>
  );
}
