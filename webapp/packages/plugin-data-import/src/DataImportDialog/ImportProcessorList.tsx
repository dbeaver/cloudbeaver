/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ItemList, ListItem, ListItemDescription, ListItemIcon, ListItemName, StaticImage } from '@cloudbeaver/core-blocks';
import { type TransferProcessor, useTransferProcessors } from '@cloudbeaver/plugin-data-export';

import classes from './ImportProcessorList.module.css';

interface Props {
  onSelect: (processor: TransferProcessor) => void;
  className?: string;
}

export function ImportProcessorList({ onSelect, className }: Props): React.JSX.Element {
  const processors = useTransferProcessors('import');

  return (
    <ItemList className={className}>
      {processors.map(processor => (
        <ListItem key={processor.id} onClick={() => onSelect(processor)}>
          <ListItemIcon>
            <StaticImage className={classes['staticImage']} icon={processor.icon ?? undefined} />
          </ListItemIcon>
          <ListItemName>{processor.name}</ListItemName>
          <ListItemDescription title={processor.description ?? undefined}>{processor.description}</ListItemDescription>
        </ListItem>
      ))}
    </ItemList>
  );
}
