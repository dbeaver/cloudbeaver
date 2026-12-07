/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { globSync, readFileSync, writeFileSync } from 'node:fs';
import { buildASTSchema, concatAST, parse, printSchema } from 'graphql';

const documents = [...globSync('../../../server/bundles/*/schema/**/*.graphqls')].sort().map(path => parse(readFileSync(path, 'utf8')));
writeFileSync('.effect-schema.graphql', printSchema(buildASTSchema(concatAST(documents))));
