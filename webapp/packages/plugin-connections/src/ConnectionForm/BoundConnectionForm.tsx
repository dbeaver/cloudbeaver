/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { useS } from '@cloudbeaver/core-blocks';

import style from './ConnectionForm.module.css';
import { ConnectionFormView, type IConnectionFormComponentProps, type IConnectionFormRenderServices } from './ConnectionFormView.js';

interface IBoundConnectionFormProps extends IConnectionFormComponentProps {
  services: IConnectionFormRenderServices;
}

export const BoundConnectionForm = observer<IBoundConnectionFormProps>(function BoundConnectionForm({ services, ...props }) {
  const styles = useS(style);

  return <ConnectionFormView {...props} renderInputs={{ ...services, styles }} />;
});
