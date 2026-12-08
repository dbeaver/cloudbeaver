/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createElement } from 'react';

import { s } from '../s.js';
import { useS } from '../useS.js';
import style from './TableHeader.module.css';

interface Props {
  fixed?: boolean;
  className?: string;
}

export const TableHeader: React.FC<React.PropsWithChildren<Props>> = function TableHeader({ fixed, children, className }) {
  const styles = useS(style);

  return createElement('thead', { className: s(styles, { fixed, tableHeader: true }, className) }, createElement('tr', null, children));
};
