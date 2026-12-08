/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createElement } from 'react';

import { useService } from '@cloudbeaver/core-di';

import { TopNavBar } from './TopNavBar.js';
import { TopNavService } from './TopNavService.js';

export { bindPublicTopNavBar } from './bindPublicTopNavBar.js';

interface Props {
  className?: string;
}

export const PublicTopNavBar: React.FC<Props> = function PublicTopNavBar({ className }) {
  const topNavService = useService(TopNavService);
  return createElement(TopNavBar, { className, container: topNavService.placeholder });
};
