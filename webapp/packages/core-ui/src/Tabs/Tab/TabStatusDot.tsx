/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useS } from '@cloudbeaver/core-blocks';

import styles from './TabStatusDot.module.css';

export interface ITabStatusDotProps {
  label: string;
}

export const TabStatusDot: React.FC<ITabStatusDotProps> = function TabStatusDot({ label }) {
  const style = useS(styles);

  return (
    <span className={style['statusDot']}>
      <span className="tw:sr-only">{label}</span>
    </span>
  );
};
