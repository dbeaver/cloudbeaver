/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * You may obtain a copy of the License at the project root.
 */
import { UnstyledButton } from '@dbeaver/ui-kit';

import styles from './SkipNavLinks.module.css';

interface Props {
  children: string;
  disabled?: boolean;
  onClick: () => void;
}

export function SkipNavButton({ children, disabled, onClick }: Props): React.ReactElement {
  return (
    <UnstyledButton type="button" className={styles['skipNavLink']} disabled={disabled} onClick={onClick}>
      {children}
    </UnstyledButton>
  );
}
