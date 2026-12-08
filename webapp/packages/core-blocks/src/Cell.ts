/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { createElement } from 'react';

import style from './Cell.module.css';
import { Container } from './Containers/Container.js';
import { s } from './s.js';
import { useS } from './useS.js';
import { Command, type CommandProps } from '@dbeaver/ui-kit';

interface Props extends CommandProps {
  description?: React.ReactNode | string;
  before?: React.ReactElement;
  after?: React.ReactElement;
  ripple?: boolean;
  big?: boolean;
  className?: string;
  children?: React.ReactNode;
  render?: React.ReactElement;
}

export const Cell = observer(function Cell({ render, before, after, description, className, ripple = true, big, children, ...rest }: Props) {
  const styles = useS(style);

  return createElement(
    Command,
    { ...rest, render: render ?? createElement('div'), className: s(styles, { ripple, big }, className) },
    createElement(
      Container,
      { className: s(styles, { main: true }), gap: true, parent: true, center: true, dense: true },
      before && createElement(Container, { className: s(styles, { before: true }), keepSize: true }, before),
      (children || description) &&
        createElement(
          Container,
          { className: s(styles, { info: true }), zeroBasis: true },
          children,
          description && createElement(Container, { className: s(styles, { description: true }) }, description),
        ),
      after && createElement(Container, { className: s(styles, { after: true }), keepSize: true }, after),
    ),
  );
});
