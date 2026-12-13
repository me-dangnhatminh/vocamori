import { existsSync, readFileSync } from 'node:fs';
import { dirname, posix, resolve } from 'node:path';
import ts from 'typescript';
import { collectFiles, openapiPath, type Diagnostic } from './repository';

declare const Bun: { YAML: { parse(text: string): unknown } };

const methods = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS', 'TRACE']);
const app = 'apps/web/src/app';
export function apiRoutes(root: string) {
  return new Map(
    collectFiles(root, `${app}/api`, (path) => path.endsWith('/route.ts')).map((file) => [
      dirname(file)
        .slice(app.length)
        .replace(/\[([^\]]+)\]/g, '{$1}'),
      file,
    ]),
  );
}

function exportedMethods(tree: ts.SourceFile) {
  const exports = new Set<string>();
  for (const node of tree.statements) {
    if (ts.isExportDeclaration(node) && !node.isTypeOnly && node.exportClause && ts.isNamedExports(node.exportClause)) {
      for (const item of node.exportClause.elements) if (!item.isTypeOnly) exports.add(item.name.text);
    }
    if (
      !ts.canHaveModifiers(node) ||
      !ts.getModifiers(node)?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)
    )
      continue;
    if (ts.isFunctionDeclaration(node) && node.name && node.body) exports.add(node.name.text);
    if (ts.isVariableStatement(node)) {
      for (const declaration of node.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name)) exports.add(declaration.name.text);
      }
    }
  }
  return [...exports].filter((name) => methods.has(name));
}

function handlerFile(root: string, routeFile: string, tree: ts.SourceFile, operationId: string) {
  for (const statement of tree.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
    const module = statement.moduleSpecifier.text;
    const bindings = statement.importClause?.namedBindings;
    if (!module.startsWith('.') || !bindings || !ts.isNamedImports(bindings)) continue;
    if (
      !bindings.elements.some(
        (element) =>
          !element.isTypeOnly &&
          element.name.text === operationId &&
          (!element.propertyName || element.propertyName.text === operationId),
      )
    )
      continue;
    const candidate = posix.normalize(posix.join(posix.dirname(routeFile), module));
    return [`${candidate}.ts`, `${candidate}.tsx`, `${candidate}/index.ts`].find((file) =>
      existsSync(resolve(root, file)),
    );
  }
}

export interface Operation {
  method: string;
  path: string;
  operationId?: string;
  routeFile?: string;
  handlerFile?: string;
  file: string;
  line?: number;
}

export function readApi(root: string) {
  const diagnostics: Diagnostic[] = [];
  const operations: Operation[] = [];
  const absolute = resolve(root, openapiPath);
  const routes = apiRoutes(root);
  const report = (code: string, message: string, file = openapiPath, line?: number) => {
    diagnostics.push({ code, severity: 'error', file, line, message });
  };
  if (!existsSync(absolute)) return { operations, diagnostics };
  const raw = readFileSync(absolute, 'utf8');
  try {
    const data = Bun.YAML.parse(raw) as { paths?: Record<string, Record<string, { operationId?: string }>> };
    if (!data?.paths || typeof data.paths !== 'object' || Array.isArray(data.paths)) {
      throw new Error('Expected a paths mapping');
    }
    const lines = raw.split(/\r?\n/);
    for (const [path, operationsByMethod] of Object.entries(data.paths)) {
      if (!path.startsWith('/api/')) continue;
      if (!operationsByMethod || typeof operationsByMethod !== 'object' || Array.isArray(operationsByMethod)) {
        report('DOC-API-YAML', `Expected a path item for ${path}`);
        continue;
      }
      const routeFile = routes.get(path);
      const pathLine = lines.findIndex((line) => line.trim() === `${path}:`);
      if (!routeFile)
        report('DOC-API-ROUTE', `OpenAPI path ${path} has no route file`, openapiPath, pathLine + 1 || undefined);
      for (const [key, operation] of Object.entries(operationsByMethod)) {
        const method = key.toUpperCase();
        if (!methods.has(method)) continue;
        const line = pathLine < 0 ? undefined : pathLine + 1;
        operations.push({ method, path, operationId: operation?.operationId, routeFile, file: openapiPath, line });
      }
    }
    for (const [path, routeFile] of routes) {
      if (!Object.hasOwn(data.paths, path)) {
        report('DOC-API-ROUTE', `Missing OpenAPI path ${path} for ${routeFile}`);
        continue;
      }
      const tree = ts.createSourceFile(
        routeFile,
        readFileSync(resolve(root, routeFile), 'utf8'),
        ts.ScriptTarget.Latest,
      );
      const exported = exportedMethods(tree);
      const documented = operations.filter((operation) => operation.path === path);
      for (const operation of documented) {
        if (operation.operationId) operation.handlerFile = handlerFile(root, routeFile, tree, operation.operationId);
      }
      for (const method of exported) {
        if (!documented.some((operation) => operation.method === method)) {
          report('DOC-API-METHOD', `OpenAPI is missing ${method} ${path}`);
        }
      }
      for (const operation of documented) {
        if (!exported.includes(operation.method)) {
          report(
            'DOC-API-METHOD',
            `${operation.method} ${path} has no matching export in ${routeFile}`,
            openapiPath,
            operation.line,
          );
        }
      }
    }
  } catch (error) {
    report('DOC-API-YAML', error instanceof Error ? error.message : String(error));
  }
  return { operations, diagnostics };
}
