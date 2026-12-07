/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Combobox, Container, FieldCheckbox, useTranslate } from '@cloudbeaver/core-blocks';
import type { DataTransferOutputSettings } from '@cloudbeaver/core-sdk';

import { useDefaultExportSettings } from './useDefaultExportSettings.js';

interface Props {
  outputSettings: Readonly<DataTransferOutputSettings>;
  onChange: (change: Partial<DataTransferOutputSettings>) => void;
}

export function OutputOptionsForm({ outputSettings, onChange }: Props): React.JSX.Element {
  const translate = useTranslate();
  const { supportedEncodings } = useDefaultExportSettings();

  return (
    <Container gap parent>
      <Container wrap gap flexEnd>
        <Combobox name="encoding" value={outputSettings.encoding} items={[...supportedEncodings]} tiny onSelect={encoding => onChange({ encoding })}>
          Encoding
        </Combobox>
        <Container vertical gap>
          <FieldCheckbox name="insertBom" checked={outputSettings.insertBom} small onChange={insertBom => onChange({ insertBom })}>
            Insert BOM
          </FieldCheckbox>
          <FieldCheckbox name="compress" checked={outputSettings.compress} small onChange={compress => onChange({ compress })}>
            {translate('data_transfer_output_settings_compress')}
          </FieldCheckbox>
        </Container>
      </Container>
    </Container>
  );
}
