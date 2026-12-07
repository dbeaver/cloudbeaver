/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ItemList } from '@cloudbeaver/core-blocks';
import type { TransferProcessor } from '../../Processors/useTransferProcessors.js';

import { ProcessorItem } from './ProcessorItem.js';

interface Props {
  processors: readonly TransferProcessor[];
  onSelect: (processor: TransferProcessor) => void;
  className?: string;
}

export function ExportProcessorList({ processors, onSelect, className }: Props): React.JSX.Element {
  return (
    <ItemList className={className}>
      {processors.map(processor => (
        <ProcessorItem key={processor.id} processor={processor} onSelect={onSelect} />
      ))}
    </ItemList>
  );
}
