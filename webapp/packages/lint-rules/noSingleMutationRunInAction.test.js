/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { RuleTester } from 'oxlint/plugins-dev';

import plugin from './plugin.js';
import rule from './noSingleMutationRunInAction.js';

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({ languageOptions: { parserOptions: { lang: 'tsx' } } });
const name = 'no-single-mutation-run-in-action';
const mobx = 'import { runInAction } from "mobx";';

ruleTester.run(name, rule, {
  valid: [
    `${mobx} runInAction(() => { state.data = data; state.loading = false; });`,
    `${mobx} runInAction(() => (state.x = state.y = 1));`,
    `${mobx} runInAction(() => { state.x = update(); });`,
    `${mobx} runInAction(() => store.reset());`,
    `${mobx} autorun(() => runInAction(() => { target.x = source.x; }));`,
    `${mobx} runInAction(() => { store.current.x = value; });`,
    `${mobx} runInAction(() => { state[nextKey()] = value; });`,
    `${mobx} runInAction(() => state.count++);`,
    `${mobx} runInAction(() => { state.count += 2; });`,
    `${mobx} runInAction(async () => { state.loading = true; });`,
    `${mobx} function f(runInAction) { runInAction(() => { state.x = 1; }); }`,
    'import { runInAction } from "other"; runInAction(() => { state.x = 1; });',
    'import * as mobx from "mobx"; mobx.action(() => { state.x = 1; });',
  ],
  invalid: [
    `${mobx} runInAction(() => { this.loading = false; });`,
    `${mobx} runInAction(() => (state.query = value));`,
    `${mobx} runInAction(function reset() { return state.items = []; });`,
    'import { runInAction as run } from "mobx"; run(() => { state[key] = null; });',
    'import * as mobx from "mobx"; mobx.runInAction(() => delete state.error);',
  ].map(code => ({ code, output: null, errors: [{ messageId: 'singleMutation' }] })),
});

it('registers the single mutation rule as a recommended error', () => {
  assert.equal(plugin.rules[name], rule);
  assert.equal(plugin.configs.recommended.rules[`@cloudbeaver/${name}`], 'error');
});
