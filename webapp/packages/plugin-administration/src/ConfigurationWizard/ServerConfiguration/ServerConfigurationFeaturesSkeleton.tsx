/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { AdministrationLoadingStatus, AdministrationSkeleton } from '@cloudbeaver/core-administration';
import { CardSection, s, useS } from '@cloudbeaver/core-blocks';

import { ServerConfigurationFeatureGroup } from './Features/ServerConfigurationFeatureGroup.js';
import styles from './Features/ServerConfigurationFeatures.module.css';

export function ServerConfigurationFeaturesSkeleton(): React.JSX.Element {
  const classes = useS(styles);

  return (
    <AdministrationLoadingStatus className={s(classes, { layout: true })}>
      <div className={s(classes, { grid: true })} aria-hidden="true">
        {[0, 1].map(group => (
          <ServerConfigurationFeatureGroup key={group} title={<AdministrationSkeleton className="tw:my-1 tw:h-4 tw:w-32" />}>
            {[0, 1, 2, 3].map(row => (
              <CardSection key={row} className="tw:flex tw:gap-3">
                <AdministrationSkeleton className="tw:size-5" />
                <div className="tw:flex tw:flex-1 tw:flex-col tw:gap-3">
                  <AdministrationSkeleton className="tw:h-4 tw:w-1/2" />
                  <AdministrationSkeleton className="tw:h-3 tw:w-5/6" />
                </div>
              </CardSection>
            ))}
          </ServerConfigurationFeatureGroup>
        ))}
      </div>
    </AdministrationLoadingStatus>
  );
}
