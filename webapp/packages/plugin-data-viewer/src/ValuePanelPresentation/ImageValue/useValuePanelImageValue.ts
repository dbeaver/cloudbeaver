/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, computed, observable } from 'mobx';

import { useSessionNotifications, useObservableRef } from '@cloudbeaver/core-blocks';
import { promptForFiles } from '@cloudbeaver/core-browser';
import { captureConnectionRead, cachedConnection, useConnectionSnapshot } from '@cloudbeaver/core-connections';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { useEffect, useRef } from 'react';
import { useService } from '@cloudbeaver/core-di';
import { getMIME, isImageFormat, isValidUrl } from '@cloudbeaver/core-utils';
import { download } from '@dbeaver/js-helpers';
import { isResultSetBinaryValue } from '@dbeaver/result-set-api';

import { createResultSetBlobValue } from '../../DatabaseDataModel/Actions/ResultSet/createResultSetBlobValue.js';
import { isResultSetBlobValue } from '../../DatabaseDataModel/Actions/ResultSet/isResultSetBlobValue.js';
import { isResultSetFileValue } from '../../DatabaseDataModel/Actions/ResultSet/isResultSetFileValue.js';
import { ResultSetDataContentAction } from '../../DatabaseDataModel/Actions/ResultSet/ResultSetDataContentAction.js';
import type { IDatabaseDataModel } from '../../DatabaseDataModel/IDatabaseDataModel.js';
import { DataViewerService } from '../../DataViewerService.js';
import { ResultSetDataSource } from '../../ResultSet/ResultSetDataSource.js';
import { IDatabaseDataSelectAction } from '../../DatabaseDataModel/Actions/IDatabaseDataSelectAction.js';
import { IDatabaseDataFormatAction } from '../../DatabaseDataModel/Actions/IDatabaseDataFormatAction.js';
import { IDatabaseDataEditAction } from '../../DatabaseDataModel/Actions/IDatabaseDataEditAction.js';
import { GridSelectAction } from '../../DatabaseDataModel/Actions/Grid/GridSelectAction.js';
import type { IGridDataKey } from '../../DatabaseDataModel/Actions/Grid/IGridDataKey.js';

import type { IDatabaseValueHolder } from '../../DatabaseDataModel/Actions/IDatabaseValueHolder.js';

interface Props {
  model: IDatabaseDataModel<ResultSetDataSource>;
  resultIndex: number;
}

interface IImageValue extends Props {
  readonly selectedCell: IGridDataKey | undefined;
  readonly cellHolder: IDatabaseValueHolder<IGridDataKey> | null;
  readonly cellValue: unknown;
  readonly contentAction: ResultSetDataContentAction;
  readonly src: string | Blob | null;
  readonly canSave: boolean;
  readonly canUpload: boolean;
  readonly truncated: boolean;
  download(): Promise<void>;
  upload(): Promise<void>;
  loadFullImage(): Promise<void>;
}

export function useValuePanelImageValue({ model, resultIndex }: Props): IImageValue {
  const notificationService = useSessionNotifications();
  const session = useEffectSession();
  const uploadRevision = useRef(0);
  useEffect(
    () => () => {
      uploadRevision.current++;
    },
    [session, model, resultIndex],
  );

  const dataViewerService = useService(DataViewerService);
  const connection = useConnectionSnapshot(model.source.executionContext?.context);
  const selectAction = model.source.getAction(resultIndex, IDatabaseDataSelectAction, GridSelectAction);
  const formatAction = model.source.getAction(resultIndex, IDatabaseDataFormatAction);
  const contentAction = model.source.getAction(resultIndex, ResultSetDataContentAction);
  const editAction = model.source.getAction(resultIndex, IDatabaseDataEditAction);

  return useObservableRef(
    () => ({
      get selectedCell(): IGridDataKey | undefined {
        return this.selectAction.getActiveElements()?.[0];
      },
      get cellHolder() {
        if (this.selectedCell === undefined) {
          return null;
        }

        return this.formatAction.get(this.selectedCell);
      },
      get cellValue() {
        return this.cellHolder?.value ?? null;
      },
      get src(): string | Blob | null {
        if (isResultSetBlobValue(this.cellValue)) {
          // uploaded file preview
          return this.cellValue.blob;
        }

        if (this.staticSrc) {
          return this.staticSrc;
        }

        if (this.cacheBlob) {
          // uploaded file preview
          return this.cacheBlob;
        }

        return null;
      },
      get staticSrc(): string | null {
        if (this.truncated) {
          return null;
        }

        if (isResultSetBinaryValue(this.cellValue)) {
          return `data:${getMIME(this.cellValue.binary)};base64,${this.cellValue.binary}`;
        }

        if (typeof this.cellValue === 'string' && isValidUrl(this.cellValue) && isImageFormat(this.cellValue)) {
          return this.cellValue;
        }

        return null;
      },
      get cacheBlob() {
        if (!this.selectedCell) {
          return null;
        }

        return this.contentAction.retrieveBlobFromCache(this.selectedCell);
      },
      get canSave() {
        if (!this.dataViewerService.canExportData) {
          return false;
        }

        if (this.truncated && this.cellHolder) {
          return this.contentAction.isDownloadable(this.cellHolder);
        }

        return !!this.staticSrc && !this.truncated;
      },
      get canUpload() {
        if (!this.cellHolder || !this.connection || !this.dataViewerService.isDataEditable(this.connection)) {
          return false;
        }

        return this.formatAction.isBinary(this.cellHolder);
      },
      get truncated() {
        if (isResultSetFileValue(this.cellValue)) {
          return false;
        }

        return !!this.cellHolder && this.contentAction.isBlobTruncated(this.cellHolder);
      },
      async download() {
        try {
          if (this.src) {
            download(this.src, '', true);
            return;
          }

          if (this.selectedCell) {
            await this.contentAction.downloadFileData(this.selectedCell);
            return;
          }

          throw new Error("Can't save image");
        } catch (exception: any) {
          this.notificationService.logException(exception, 'data_viewer_presentation_value_content_download_error');
        }
      },
      async upload() {
        const revision = ++uploadRevision.current;
        const session = this.session;
        const { source } = this.model;
        const execution = source.executionContext;
        const key = execution?.context;
        const result = source.getResult(this.resultIndex);
        const connection = this.connection;
        const selected = this.selectedCell;
        const edit = this.editAction;

        if (!session?.active || !key || !result || !selected || !this.canUpload || cachedConnection(session, key) !== connection) {
          return;
        }

        const admitted = captureConnectionRead(session, key);
        const current = () => {
          const cell = this.selectAction.getActiveElements()?.[0];
          return (
            revision === uploadRevision.current &&
            admitted() &&
            this.session === session &&
            this.model.source === source &&
            source.executionContext === execution &&
            execution?.context === key &&
            source.getResult(this.resultIndex) === result &&
            this.connection === connection &&
            this.editAction === edit &&
            cell?.row.index === selected.row.index &&
            cell.row.subIndex === selected.row.subIndex &&
            cell.column.index === selected.column.index &&
            this.canUpload
          );
        };

        if (!current()) {
          return;
        }

        try {
          const files = await promptForFiles();
          const file = files?.[0];

          if (file && current()) {
            edit.set(selected, createResultSetBlobValue(file));
          }
        } catch (exception: any) {
          if (current()) {
            this.notificationService.logException(exception, 'ui_upload_file_fail');
          }
        }
      },
      async loadFullImage() {
        if (!this.selectedCell) {
          return;
        }

        try {
          await this.contentAction.resolveFileDataUrl(this.selectedCell);
        } catch (exception: any) {
          this.notificationService.logException(exception, 'data_viewer_presentation_value_content_download_error');
        }
      },
    }),
    {
      selectedCell: computed,
      cellValue: computed,
      canUpload: computed,
      src: computed,
      cacheBlob: computed,
      canSave: computed,
      truncated: computed,
      model: observable.ref,
      connection: observable.ref,
      resultIndex: observable.ref,
      download: action.bound,
      upload: action.bound,
      loadFullImage: action.bound,
    },
    { model, resultIndex, notificationService, selectAction, formatAction, contentAction, editAction, dataViewerService, connection, session },
  );
}
