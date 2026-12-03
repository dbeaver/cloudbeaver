/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { clsx } from '@dbeaver/ui-kit';

import styles from './AdministrationSkeleton.module.css';

export function AdministrationSkeleton({ className }: { className?: string }): React.JSX.Element {
  return <div aria-hidden="true" className={clsx(styles['skeleton'], className)} />;
}
