/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parseSync, Visitor } from 'oxc-parser';

function getModule(program) {
  const imports = new Map();
  const classes = new Map();

  for (const statement of program.body) {
    const declaration = statement.declaration ?? statement;

    if (declaration.type === 'ClassDeclaration') {
      classes.set(declaration.id?.name, declaration);
    } else if (statement.type === 'ImportDeclaration') {
      for (const { local, imported } of statement.specifiers) {
        imports.set(local.name, { name: imported?.name, source: statement.source.value });
      }
    }
  }

  function diName(node) {
    const binding = imports.get(node?.name);

    return binding && binding.source !== '@cloudbeaver/core-di' ? undefined : (binding?.name ?? node?.name);
  }

  return { imports, classes, diName };
}

// Only follow direct local imports from module.ts. Unresolved imports are left to TypeScript.
function resolveClass(module, directory, name) {
  const binding = module.imports.get(name);

  if (binding) {
    const file = path.resolve(directory, binding.source.replace(/\.(js|ts)$/, '') + '.ts');

    if (!binding.source.startsWith('./') || !file.startsWith(directory + path.sep)) {
      return;
    }

    try {
      module = getModule(parseSync(file, readFileSync(file, 'utf8')).program);
      name = binding.name;
    } catch {
      return;
    }
  }

  const declaration = module.classes.get(name);

  if (declaration) {
    const members = declaration.body.body;
    const methods = members.filter(member => member.kind === 'method' && !member.static && !['private', 'protected'].includes(member.accessibility));

    const register = methods.find(member => member.key.name === 'register');
    const load = methods.find(member => member.key.name === 'load' && member.value.params.length === 0);

    return { name, members, register, load, imports: module.imports, isBootstrap: module.diName(declaration.superClass) === 'Bootstrap' };
  }
}

function registeredServices({ members, register, imports }) {
  const calls = new Set();

  if (!register?.value.body) {
    return calls;
  }

  const fields = new Map();
  const constructor = members.find(member => member.kind === 'constructor');

  for (const { parameter } of constructor?.value.params ?? []) {
    const type = parameter?.typeAnnotation?.typeAnnotation.typeName?.name;

    if (type) {
      fields.set(parameter.name, imports.get(type)?.name ?? type);
    }
  }

  new Visitor({
    CallExpression({ callee, arguments: args }) {
      const field = callee.object;

      if (callee.property?.name === 'register' && !args.length && field?.object?.type === 'ThisExpression') {
        calls.add(fields.get(field.property.name));
      }
    },
  }).visit(register.value.body);

  return calls;
}

export default {
  meta: {
    type: 'problem',
    docs: { description: 'Allow at most one bootstrap per plugin and delegate initialization to services.' },
    schema: [],
    messages: {
      multiple:
        'A plugin can register at most one Bootstrap. Found {{count}}. Convert the others to services and call their register() methods from the plugin bootstrap.',
      extraClass: '{{service}} must not extend Bootstrap. Call its register() method from {{bootstrap}}.register().',
      serviceLoad: 'Move the logic from {{service}}.load() into {{bootstrap}}.load(). Registration services should only implement register().',
      missingCall: '{{bootstrap}}.register() must call register() on the injected {{service}} instance.',
    },
  },
  create: function create(context) {
    if (!/(?:^|\/)packages\/plugin-(?!set-)[^/]+\/src\/module\.ts$/.test(context.filename.replaceAll('\\', '/'))) {
      return {};
    }

    const module = getModule(context.sourceCode.ast);
    const directory = path.dirname(path.resolve(context.filename));
    const bootstraps = [];
    const services = new Map();
    const preload = new Set();

    return {
      'CallExpression:exit'({ callee, arguments: args }) {
        if (!['addSingleton', 'addScoped', 'addTransient'].includes(callee.property?.name)) {
          return;
        }

        const target = args[1] ?? args[0];
        const implementation = module.diName(target?.callee) === 'proxy' ? target.arguments[0] : target;
        const token = module.diName(args[0]);

        if (token === 'Bootstrap') {
          bootstraps.push({ node: args[0], name: implementation?.name });
        } else if (token === 'IPreloadService') {
          preload.add(implementation?.name);
        } else if (implementation?.type === 'Identifier') {
          services.set(implementation.name, implementation);
        }
      },
      'Program:exit'() {
        if (bootstraps.length > 1) {
          context.report({ node: bootstraps[1].node, messageId: 'multiple', data: { count: bootstraps.length } });
          return;
        }

        const name = bootstraps[0]?.name;
        const bootstrap = name && resolveClass(module, directory, name);

        if (!bootstrap) {
          return;
        }

        const registered = registeredServices(bootstrap);
        services.delete(name);

        for (const [service, node] of services) {
          const target = resolveClass(module, directory, service);
          const data = { bootstrap: name, service };

          if (target?.isBootstrap) {
            context.report({ node, messageId: 'extraClass', data });
          } else if (target?.register && !preload.has(service)) {
            if (target.load) {
              context.report({ node, messageId: 'serviceLoad', data });
            }

            if (target.register.value.params.length === 0 && !registered.has(target.name)) {
              context.report({ node, messageId: 'missingCall', data });
            }
          }
        }
      },
    };
  },
};
