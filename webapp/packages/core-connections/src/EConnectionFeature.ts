/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

export enum EConnectionFeature {
  connected = 'connected',
  userPasswordChange = 'userPasswordChange',
  virtual = 'virtual',
  temporary = 'temporary',
  flat = 'flat',
  readOnly = 'readOnly',
  provided = 'provided',
  manageable = 'manageable',

  restrictDataEdit = 'restrictDataEdit',
  restrictScriptExecute = 'restrictScriptExecute',
  restrictDataImport = 'restrictDataImport',
  restrictMetadataEdit = 'restrictMetadataEdit',
}
