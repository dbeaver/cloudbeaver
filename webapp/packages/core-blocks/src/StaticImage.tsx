/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useImageSource } from './PlatformIcons/useImageSource.js';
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
  const { ref, url } = useImageSource(icon);

  if (!icon) {
    return null;
  }

  return (
    <img {...imgProps} ref={ref} alt={title} className={s(styles, { block }, className)} src={url} title={title} width={width} onClick={onClick} />
  );
};
