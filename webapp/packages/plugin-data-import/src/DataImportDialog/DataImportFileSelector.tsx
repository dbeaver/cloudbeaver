/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Container, Group, InputFiles, s, Table, TableBody, TableColumnHeader, TableHeader, useS, useTranslate } from '@cloudbeaver/core-blocks';

import { DataImportFileItem } from './DataImportFileItem.js';
import classes from './DataImportFileSelector.module.css';

interface Props {
  file: File | null;
  fileExtension?: string | null;
  onChange: (file: File | null) => void;
}

export function DataImportFileSelector({ file, fileExtension, onChange }: Props): React.JSX.Element {
  const translate = useTranslate();
  const style = useS(classes);

  function handleFileSelect(value: FileList | null) {
    if (value?.[0]) {
      onChange(value[0]);
    }
  }

  const extension = fileExtension ? `.${fileExtension}` : undefined;

  return (
    <Group box overflow>
      <Table>
        <TableHeader fixed>
          <TableColumnHeader className={s(style, { columnHeader: true })} heightBig>
            {translate('ui_name')}
          </TableColumnHeader>
          <TableColumnHeader className={s(style, { columnHeader: true })} heightBig flex>
            <Container zeroBasis />
            <InputFiles accept={extension} aria-label={translate('ui_upload_file')} hideTags keepSize onChange={handleFileSelect} />
          </TableColumnHeader>
        </TableHeader>
        <TableBody>{file && <DataImportFileItem id={file.name} name={file.name} tooltip={file.name} onDelete={() => onChange(null)} />}</TableBody>
      </Table>
    </Group>
  );
}
