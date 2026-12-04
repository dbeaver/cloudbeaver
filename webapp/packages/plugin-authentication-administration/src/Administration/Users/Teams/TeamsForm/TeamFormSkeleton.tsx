/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { AdministrationFieldSkeleton, AdministrationLoadingStatus, AdministrationSkeleton } from '@cloudbeaver/core-administration/loading';
import { Container, Group, GroupTitle, s, useS } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { ServerConfigResource } from '@cloudbeaver/core-root';

import styles from './TeamForm.module.css';

export function TeamFormSkeleton(): React.JSX.Element {
  const style = useS(styles);
  const serverConfigResource = useService(ServerConfigResource);

  return (
    <AdministrationLoadingStatus className="tw:flex tw:min-h-0 tw:flex-col tw:overflow-hidden">
      <Container className={s(style, { topBar: true })} gap keepSize noWrap>
        <div className="tw:flex tw:h-12 tw:flex-1 tw:items-end tw:gap-8 tw:px-4 tw:pb-3">
          <AdministrationSkeleton className="tw:h-3 tw:w-16" />
          <AdministrationSkeleton className="tw:h-3 tw:w-16" />
          <AdministrationSkeleton className="tw:h-3 tw:w-28" />
        </div>
        <Container keepSize noWrap center gap compact>
          <AdministrationSkeleton className="tw:h-8 tw:w-16" />
          <AdministrationSkeleton className="tw:h-8 tw:w-16" />
        </Container>
      </Container>
      <Container overflow>
        <Group small gap>
          <AdministrationFieldSkeleton />
          <AdministrationFieldSkeleton />
          <AdministrationFieldSkeleton kind="textarea" />
        </Group>
        {!serverConfigResource.distributed && (
          <Group small gap>
            <GroupTitle>
              <AdministrationSkeleton className="tw:h-3 tw:w-28" />
            </GroupTitle>
            <AdministrationFieldSkeleton kind="checkbox" description />
            <AdministrationFieldSkeleton kind="checkbox" description />
          </Group>
        )}
      </Container>
    </AdministrationLoadingStatus>
  );
}
