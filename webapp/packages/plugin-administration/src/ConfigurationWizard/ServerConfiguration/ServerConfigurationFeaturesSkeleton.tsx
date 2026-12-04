/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { AdministrationFieldSkeleton, AdministrationLoadingStatus, AdministrationSkeleton } from '@cloudbeaver/core-administration/loading';
import { Card, CardHeader, CardSection, s, useS } from '@cloudbeaver/core-blocks';

import styles from './Features/ServerConfigurationFeatures.module.css';

const GROUPS = ['connections', 'workspace', 'additional'];

export function ServerConfigurationFeaturesSkeleton(): React.JSX.Element {
  const classes = useS(styles);

  return (
    <AdministrationLoadingStatus className={s(classes, { layout: true })}>
      <div className={s(classes, { grid: true })}>
        {GROUPS.map(group => (
          <Card key={group}>
            <CardHeader>
              <AdministrationSkeleton className="tw:h-4 tw:w-32" />
            </CardHeader>
            <CardSection>
              <AdministrationFieldSkeleton kind="checkbox" description />
            </CardSection>
            <CardSection>
              <AdministrationFieldSkeleton kind="checkbox" description />
            </CardSection>
          </Card>
        ))}
      </div>
    </AdministrationLoadingStatus>
  );
}
