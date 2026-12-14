/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { describe, it } from 'node:test';
import { RuleTester } from 'oxlint/plugins-dev';

import rule from './exportedInterfaceName.js';

RuleTester.describe = describe;
RuleTester.it = it;

new RuleTester({ languageOptions: { parserOptions: { lang: 'ts' } } }).run('exported-interface-name', rule, {
  valid: [
    'export interface IConnection {}',
    'export interface IConnection_Options {}',
    'interface Connection {}',
    'interface Connection {} export type { Connection } from "./connection.js";',
    'export type Connection = string;',
  ],
  invalid: [
    'export interface Connection {}',
    'export default interface Connection {}',
    'interface Connection {} export type { Connection as IConnection };',
    'export interface Iconnection {}',
  ].map(code => ({ code, errors: [{ messageId: 'invalidName' }] })),
});
