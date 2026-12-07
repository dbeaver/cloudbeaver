/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { ConnectionImageWithMask, ConnectionImageWithMaskSvgStyles, s, SContext, type StyleRegistry, useS } from '@cloudbeaver/core-blocks';
import { useConnectionExactRead, useDriverCatalogList, useDriverSnapshot } from '@cloudbeaver/core-connections';

import styles from './ConnectionIcon.module.css';
import ConnectionImageWithMaskSvgBackgroundStyles from './ConnectionImageWithMask.module.css';
import type { IConnectionSelectorExtraProps } from './IConnectionSelectorExtraProps.js';

export interface ConnectionIconProps extends IConnectionSelectorExtraProps {
  size?: number;
  className?: string;
}

const registry: StyleRegistry = [
  [
    ConnectionImageWithMaskSvgStyles,
    {
      mode: 'append',
      styles: [ConnectionImageWithMaskSvgBackgroundStyles],
    },
  ],
];

export const ConnectionIconLazyPart = observer<ConnectionIconProps>(function ConnectionIconLazyPart({
  connectionKey,
  size = 24,
  small = true,
  className,
}) {
  const { connection: row } = useConnectionExactRead(connectionKey);
  useDriverCatalogList();
  const style = useS(styles, ConnectionImageWithMaskSvgBackgroundStyles);
  const driverIcon = useDriverSnapshot(row?.driverId)?.icon;

  if (!driverIcon) {
    return null;
  }

  return (
    <SContext registry={registry}>
      <ConnectionImageWithMask
        className={s(style, { connectionImageWithMask: true, small }, className)}
        icon={driverIcon}
        connected={row?.connected ?? false}
        maskId="connection-icon"
        size={size}
        paddingSize={0}
      />
    </SContext>
  );
});
