/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { compile, literal, parse } from 'subscript';

// Keep both quote styles accepted by existing property conditions.
Object.assign(parse, { string: { '"': true, "'": true } });

literal('true', true);
literal('false', false);
literal('undefined', undefined);
literal('null', undefined);

interface IContext {
  object: Record<string, any>;
}

export function evaluate(expression: string, object: Record<string, any>): boolean {
  const evaluateExpression = compile(parse(expression));
  const context: IContext = {
    object,
  };

  return !!evaluateExpression(context);
}
