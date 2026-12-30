/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

function isSimpleValue(node) {
  return (
    node.type === 'Identifier' ||
    node.type === 'Literal' ||
    (node.type === 'ArrayExpression' && node.elements.length === 0) ||
    (node.type === 'ObjectExpression' && node.properties.length === 0)
  );
}

function isDirectProperty(node) {
  return (
    node.type === 'MemberExpression' &&
    (node.object.type === 'ThisExpression' || node.object.type === 'Identifier') &&
    (!node.computed || node.property.type === 'Identifier' || node.property.type === 'Literal')
  );
}

function isSingleMutation(callback) {
  if (callback.type !== 'ArrowFunctionExpression' && callback.type !== 'FunctionExpression') {
    return false;
  }

  if (callback.async || callback.generator || callback.params.length) {
    return false;
  }

  let expression = callback.body;

  if (expression.type === 'BlockStatement') {
    if (expression.body.length !== 1) {
      return false;
    }

    const [statement] = expression.body;
    expression = statement.type === 'ReturnStatement' ? statement.argument : statement.expression;
  }

  while (expression?.type === 'ParenthesizedExpression') {
    expression = expression.expression;
  }

  // Actions are untracked. Even a single write can depend on observable reads (e.g. state.count++).
  if (expression?.type === 'AssignmentExpression') {
    return expression.operator === '=' && isDirectProperty(expression.left) && isSimpleValue(expression.right);
  }

  return expression?.type === 'UnaryExpression' && expression.operator === 'delete' && isDirectProperty(expression.argument);
}

export default {
  meta: {
    type: 'suggestion',
    docs: {
      description: 'Disallow MobX runInAction around a single direct property write in CloudBeaver.',
    },
    schema: [],
    messages: {
      singleMutation: 'Write the property directly. CloudBeaver uses enforceActions: "never", and there are no other writes to batch.',
    },
  },
  create(context) {
    function checkImport(node) {
      if (node.source.value !== 'mobx' || node.importKind === 'type') {
        return;
      }

      for (const variable of context.sourceCode.getDeclaredVariables(node)) {
        const specifier = variable.defs[0].node;
        const namespace = specifier.type === 'ImportNamespaceSpecifier';

        if (!namespace && (specifier.importKind === 'type' || specifier.imported?.name !== 'runInAction')) {
          continue;
        }

        for (const { identifier } of variable.references) {
          const callee = namespace ? identifier.parent : identifier;

          if (namespace && (callee.type !== 'MemberExpression' || callee.computed || callee.property.name !== 'runInAction')) {
            continue;
          }

          const call = callee.parent;

          if (call.type === 'CallExpression' && call.callee === callee && call.arguments.length === 1 && isSingleMutation(call.arguments[0])) {
            context.report({ node: callee, messageId: 'singleMutation' });
          }
        }
      }
    }

    const visitors = { ImportDeclaration: checkImport };

    return visitors;
  },
};
