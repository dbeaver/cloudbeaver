/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import clsx from 'clsx';

type IconNames =
  | 'replace'
  | 'replace-all'
  | 'match-word'
  | 'case'
  | 'chevron'
  | 'regex'
  | 'sort-asc'
  | 'sort-desc'
  | 'cross'
  | 'sort-unknown'
  | 'arrow-up'
  | 'arrow-down'
  | 'no-color'
  | 'fill-color';

export interface IconProps {
  name: IconNames;
  className?: string;
  /** Legacy 'medium' values use the small icon. */
  size?: 'small' | 'medium' | 'large';
  color?: string;
  style?: React.CSSProperties;
}

export function Icon({ name, className, size = 'small', color, style }: IconProps) {
  const pixels = size === 'large' ? 32 : 16;
  // The sprite has only one symbol each for cross and chevron.
  const suffix = name === 'cross' ? '_m' : name === 'chevron' || size !== 'large' ? '_sm' : '';

  return (
    <svg width={pixels} height={pixels} viewBox={`0 0 ${pixels} ${pixels}`} className={clsx('dbv-kit-icon', className)} style={{ color, ...style }}>
      <use href={`#icon-${name}${suffix}`} />
    </svg>
  );
}
