/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ComponentProps, FC } from 'react';

import { Link, Text } from '@cloudbeaver/core-blocks';
import type { TranslateFn } from '@cloudbeaver/core-localization';

import type { InstructionComponent } from './VersionUpdateService.js';

export function createBaseUpdateInstruction<T extends ComponentProps<InstructionComponent> = ComponentProps<InstructionComponent>>(
  useTranslation: (props: T) => TranslateFn,
): FC<T> {
  return function UpdateInstruction(props) {
    const { link, className } = props;
    const translate = useTranslation(props);

    if (!link) {
      return <Text className={className}>{translate('version_update_instruction_link_not_provided')}</Text>;
    }

    return (
      <div className={className}>
        {translate('version_update_instruction')}{' '}
        <Link href={link} target="_blank" rel="noopener noreferrer" inline indicator>
          {translate('version_update_instruction_link')}
        </Link>
      </div>
    );
  };
}
