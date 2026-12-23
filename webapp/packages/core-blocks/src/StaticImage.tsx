/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { resolveIcon } from '@cloudbeaver/core-utils/platform-icons';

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

  const { url, href } = resolveIcon(icon);
  const imageClassName = s(styles, { block }, className);

  // Extra img props can include handlers that require an HTMLImageElement.
  if (href && Object.keys(imgProps).every(key => key === 'height' || key === 'role' || key === 'aria-label')) {
    return (
      <svg
        role={imgProps.role ?? 'img'}
        aria-label={imgProps['aria-label'] ?? title}
        className={imageClassName}
        width={width ?? 16}
        height={imgProps.height}
        viewBox="0 0 16 16"
        onClick={onClick}
      >
        {title && <title>{title}</title>}
        <use href={href} />
      </svg>
    );
  }

  return <img {...imgProps} alt={title} className={imageClassName} src={url} title={title} width={width} onClick={onClick} />;
};
