/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { Placeholder, type PlaceholderContainer, s, useS } from '@cloudbeaver/core-blocks';

import styles from '../Features/ServerConfigurationFeatures.module.css';
import type { IConfigurationPlaceholderProps } from '../ServerConfigurationService.js';

export const ServerConfigurationSettingsForm = observer(function ServerConfigurationSettingsForm({
  container,
  ...props
}: IConfigurationPlaceholderProps & { container: PlaceholderContainer<IConfigurationPlaceholderProps> }) {
  const classes = useS(styles);

  return (
    <div className={s(classes, { layout: true })}>
      <div className={s(classes, { grid: true })}>
        <Placeholder container={container} {...props} />
      </div>
    </div>
  );
});
