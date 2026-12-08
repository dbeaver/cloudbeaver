/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { createElement, Fragment } from 'react';

import type { TLocalizationToken } from '@cloudbeaver/core-localization';

import { useTranslate } from './useTranslate.js';

export interface ITranslateProps {
  token: TLocalizationToken;
  fallback?: TLocalizationToken;
  [key: string]: any;
}

export const LegacyTranslate = observer(function LegacyTranslate({ input }: { input: ITranslateProps }) {
  const { token, fallback, ...args } = input;
  delete args['children'];
  const translate = useTranslate();

  return createElement(Fragment, null, translate(token, fallback, args));
});
