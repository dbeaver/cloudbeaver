/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { generate } from '@effect/graphql-generator/Generator';
import * as NodeServices from '@effect/platform-node/NodeServices';
import { Effect } from 'effect';
import console from 'node:console';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, relative, resolve } from 'node:path';

export async function generateEffectOperations(config, { cwd }) {
  const output = dirname(resolve(cwd, config.shared));
  const result = await Effect.runPromise(generate(config, { cwd }).pipe(Effect.provide(NodeServices.layer)));

  for (const diagnostic of result.diagnostics) {
    console.error(`${diagnostic.path}:${diagnostic.line ?? 1}:${diagnostic.column ?? 1}: ${diagnostic.severity}: ${diagnostic.message}`);
  }
  if (result.diagnostics.some(diagnostic => diagnostic.severity === 'error')) {
    return false;
  }

  const destinations = new Map(
    result.files.map(file => [
      file.path,
      resolve(
        output,
        file.path.includes('/queries/fragments/') ? 'fragments' : file.path.includes('/queries/') ? 'operations' : '.',
        basename(file.path),
      ),
    ]),
  );
  for (const file of result.files) {
    const destination = destinations.get(file.path);
    const contents = file.contents.replace(/from "(\.[^"]+)"/g, (match, specifier) => {
      const target = destinations.get(resolve(dirname(file.path), specifier.replace(/\.js$/, '.ts')));
      if (target === undefined) throw new Error(`Unmapped generated import: ${specifier}`);
      const rebased = relative(dirname(destination), target).replace(/\.ts$/, '.js');
      return `from "${rebased.startsWith('.') ? rebased : `./${rebased}`}"`;
    });
    let previous;
    try {
      previous = readFileSync(destination, 'utf8');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    if (previous !== contents) {
      mkdirSync(dirname(destination), { recursive: true });
      writeFileSync(destination, contents);
      console.log(relative(cwd, destination));
    }
  }
  return true;
}
