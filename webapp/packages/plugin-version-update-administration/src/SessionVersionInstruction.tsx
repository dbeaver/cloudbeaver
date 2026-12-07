/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ComponentProps } from 'react';

import { useServerContainerId } from '@cloudbeaver/core-root/ServerConfiguration/react/useServerContainerId.js';
import type { InstructionComponent } from '@cloudbeaver/core-version-update';

export function SessionVersionInstruction({
  Instruction,
  ...props
}: Omit<ComponentProps<InstructionComponent>, 'containerId'> & { Instruction: InstructionComponent }): React.JSX.Element {
  const containerId = useServerContainerId();

  return <Instruction {...props} containerId={containerId} />;
}
