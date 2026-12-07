/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ListItem, ListItemDescription, ListItemIcon, ListItemName, StaticImage } from '@cloudbeaver/core-blocks';
import type { TransferProcessor } from '../../Processors/useTransferProcessors.js';

import style from './ProcessorItem.module.css';

interface Props {
  processor: TransferProcessor;
  onSelect: (processor: TransferProcessor) => void;
}

export function ProcessorItem({ processor, onSelect }: Props): React.JSX.Element {
  return (
    <ListItem onClick={() => onSelect(processor)}>
      <ListItemIcon>
        <StaticImage className={style['staticImage']} icon={processor.icon ?? undefined} />
      </ListItemIcon>
      <ListItemName>{processor.name}</ListItemName>
      <ListItemDescription title={processor.description ?? undefined}>{processor.description}</ListItemDescription>
    </ListItem>
  );
}
