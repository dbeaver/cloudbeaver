/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createElement } from 'react';

import { IconOrImage } from '../IconOrImage.js';
import { s } from '../s.js';
import { useS, useSWithTheme } from '../useS.js';
import styles from './AppLogo.module.css';

interface Props {
  title: string;
  onClick?: () => void;
  iconSrc?: string;
}

interface BoundProps extends Props {
  theme: NonNullable<Parameters<typeof useSWithTheme>[0]>;
}

function useLogoStyles() {
  return useS(styles);
}

function createAppLogo<T extends Props>(useStyles: (props: T) => ReturnType<typeof useLogoStyles>): React.FC<T> {
  return function AppLogo(props) {
    const { title, onClick, iconSrc = '/icons/logo_sm.svg' } = props;
    const style = useStyles(props);

    return createElement(
      'div',
      { tabIndex: 0, className: s(style, { container: true, active: onClick !== undefined }), onClick },
      createElement(IconOrImage, { title, className: s(style, { logo: true }), icon: iconSrc }),
    );
  };
}

export const AppLogo = createAppLogo<Props>(useLogoStyles);
export const BoundAppLogo = createAppLogo<BoundProps>(({ theme }) => useSWithTheme(theme, styles));
