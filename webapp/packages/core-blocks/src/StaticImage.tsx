/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { GlobalConstants, isValidUrl } from '@cloudbeaver/core-utils';

import { getPlatformIcon } from './PlatformIcons/getPlatformIcon.js';
import { s } from './s.js';
import style from './StaticImage.module.css';
import { useS } from './useS.js';

interface Props extends React.ImgHTMLAttributes<HTMLImageElement> {
  icon?: string;
  className?: string;
  title?: string;
  width?: number;
  block?: boolean;
  onClick?: (e: React.MouseEvent) => void;
}

export const StaticImage: React.FC<Props> = function StaticImage({ icon, className, title, width, block, onClick, ...imgProps }) {
  const styles = useS(style);

  if (!icon) {
    return null;
  }

  const url = isValidUrl(icon) ? icon : GlobalConstants.absoluteUrl(icon);
  const href = icon.startsWith('platform:') && getPlatformIcon(url);

  if (href) {
    return (
      <svg
        {...(imgProps as React.SVGAttributes<SVGSVGElement>)}
        role={imgProps.role ?? 'img'}
        aria-label={imgProps['aria-label'] ?? title}
        className={s(styles, { block }, className)}
        width={width ?? 16}
        height={imgProps.height ?? width ?? 16}
        onClick={onClick as React.MouseEventHandler}
      >
        {title && <title>{title}</title>}
        <use href={href} />
      </svg>
    );
  }

  return <img {...imgProps} alt={title} className={s(styles, { block }, className)} src={url} title={title} width={width} onClick={onClick} />;
};
