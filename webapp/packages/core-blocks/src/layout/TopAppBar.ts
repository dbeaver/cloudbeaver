/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createElement } from 'react';

import { s } from '../s.js';
import { useS, useSWithTheme } from '../useS.js';
import styles from './TopAppBar.module.css';

interface Props extends React.PropsWithChildren {
  className?: string;
}

interface BoundProps extends Props {
  theme: NonNullable<Parameters<typeof useSWithTheme>[0]>;
}

function useTopAppBarStyles() {
  return useS(styles);
}

function createTopAppBar<T extends Props>(useStyles: (props: T) => ReturnType<typeof useTopAppBarStyles>): React.FC<T> {
  return function TopAppBar(props) {
    const { children, className } = props;
    const style = useStyles(props);

    return createElement('header', { className: s(style, { header: true }, className), 'data-dialog-persistent-element': true }, children);
  };
}

export const TopAppBar = createTopAppBar<Props>(useTopAppBarStyles);
export const BoundTopAppBar = createTopAppBar<BoundProps>(({ theme }) => useSWithTheme(theme, styles));
