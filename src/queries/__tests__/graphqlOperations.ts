/**
 * Helpers for the unit tests that check GraphQL operation names referenced by
 * `refetchQueries` against the operations actually defined in the source tree.
 *
 * Apollo matches string entries in `refetchQueries` by operation name and silently
 * ignores names that match no active query, so a renamed operation breaks refetching
 * without any error. These helpers let tests catch that statically.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

import { Kind, type OperationTypeNode, parse } from 'graphql';
import ts from 'typescript';

export const REPO_ROOT = path.resolve(import.meta.dirname, '../../..');

const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx']);
const SKIPPED_DIRS = new Set(['node_modules', '__generated__']);
const GQL_TAGS = new Set(['gql', 'graphql']);

/** The source roots of the app, matching `configs/tsconfig.next.json`. */
export function getSourceRoots(): string[] {
  const roots = [path.join(REPO_ROOT, 'src'), path.join(REPO_ROOT, 'kausal_common/src')];
  const privateDir = path.join(REPO_ROOT, 'private');
  if (existsSync(privateDir)) {
    for (const entry of readdirSync(privateDir, { withFileTypes: true })) {
      const srcDir = path.join(privateDir, entry.name, 'src');
      if (entry.isDirectory() && existsSync(srcDir)) roots.push(srcDir);
    }
  }
  return roots;
}

export function listSourceFiles(roots: string[] = getSourceRoots()): string[] {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!SKIPPED_DIRS.has(entry.name)) walk(fullPath);
      } else if (SOURCE_EXTENSIONS.has(path.extname(entry.name)) && !entry.name.endsWith('.d.ts')) {
        files.push(fullPath);
      }
    }
  };
  roots.forEach(walk);
  return files;
}

function parseSource(fileName: string, sourceText: string): ts.SourceFile {
  return ts.createSourceFile(fileName, sourceText, ts.ScriptTarget.Latest, true);
}

function visit(node: ts.Node, callback: (node: ts.Node) => void) {
  callback(node);
  ts.forEachChild(node, (child) => visit(child, callback));
}

/** Unwraps `(expr)`, `expr as T`, `expr satisfies T`, `<T>expr` and `expr!`. */
function skipTypeWrappers(node: ts.Expression): ts.Expression {
  while (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isTypeAssertionExpression(node) ||
    ts.isNonNullExpression(node)
  ) {
    node = node.expression;
  }
  return node;
}

function getLine(sourceFile: ts.SourceFile, node: ts.Node): number {
  return sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
}

/**
 * The GraphQL text of a gql template literal. Interpolations (`${FRAGMENT}`) are
 * dropped: they contribute fragment definitions, not the operation's own name.
 */
function getTemplateText(template: ts.TemplateLiteral): string {
  if (ts.isNoSubstitutionTemplateLiteral(template)) return template.text;
  return [template.head.text, ...template.templateSpans.map((span) => span.literal.text)].join(
    '\n'
  );
}

export type DefinedOperation = {
  name: string;
  operation: OperationTypeNode;
  file: string;
};

function isGqlTemplate(node: ts.Node): node is ts.TaggedTemplateExpression {
  return (
    ts.isTaggedTemplateExpression(node) && ts.isIdentifier(node.tag) && GQL_TAGS.has(node.tag.text)
  );
}

function getTemplateOperations(node: ts.TaggedTemplateExpression): DefinedOperation[] {
  const sourceFile = node.getSourceFile();
  const file = `${path.relative(REPO_ROOT, path.resolve(REPO_ROOT, sourceFile.fileName))}:${getLine(sourceFile, node)}`;
  return parse(getTemplateText(node.template)).definitions.flatMap((definition) =>
    definition.kind === Kind.OPERATION_DEFINITION && definition.name
      ? [{ name: definition.name.value, operation: definition.operation, file }]
      : []
  );
}

/** All named operations defined in gql`...` templates in the given source text. */
export function findDefinedOperations(fileName: string, sourceText: string): DefinedOperation[] {
  const operations: DefinedOperation[] = [];
  visit(parseSource(fileName, sourceText), (node) => {
    if (isGqlTemplate(node)) operations.push(...getTemplateOperations(node));
  });
  return operations;
}

/** Map of operation name to its definitions across all app source files. */
export function collectDefinedOperations(
  files: string[] = listSourceFiles()
): Map<string, DefinedOperation[]> {
  const operations = new Map<string, DefinedOperation[]>();
  for (const file of files) {
    const relativePath = path.relative(REPO_ROOT, file);
    for (const op of findDefinedOperations(relativePath, readFileSync(file, 'utf8'))) {
      operations.set(op.name, [...(operations.get(op.name) ?? []), op]);
    }
  }
  return operations;
}

export type StringRefetch = {
  name: string;
  location: string;
};

function isStringLiteral(
  node: ts.Node
): node is ts.StringLiteral | ts.NoSubstitutionTemplateLiteral {
  return ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node);
}

function getPropertyName(name: ts.PropertyName): string | null {
  return ts.isIdentifier(name) || ts.isStringLiteral(name) ? name.text : null;
}

/**
 * Operation names given as string literals to Apollo's refetch APIs:
 *  - `refetchQueries: [...]` options (mutations, `useMutation`, etc.),
 *  - `client.refetchQueries({ include: [...] })`,
 * including when the array is held in a variable declared in the same file.
 * The `'active'` / `'all'` shorthands are not arrays and are not reported.
 */
export function findStringRefetches(fileName: string, sourceText: string): StringRefetch[] {
  const sourceFile = parseSource(fileName, sourceText);
  const variables = new Map<string, ts.Expression>();
  const refetchExpressions: ts.Expression[] = [];

  visit(sourceFile, (node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      variables.set(node.name.text, node.initializer);
    }
    if (ts.isPropertyAssignment(node) && getPropertyName(node.name) === 'refetchQueries') {
      refetchExpressions.push(node.initializer);
    }
    if (ts.isShorthandPropertyAssignment(node) && node.name.text === 'refetchQueries') {
      refetchExpressions.push(node.name);
    }
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === 'refetchQueries'
    ) {
      const [options] = node.arguments;
      if (options && ts.isObjectLiteralExpression(options)) {
        for (const prop of options.properties) {
          if (ts.isPropertyAssignment(prop) && getPropertyName(prop.name) === 'include') {
            refetchExpressions.push(prop.initializer);
          } else if (ts.isShorthandPropertyAssignment(prop) && prop.name.text === 'include') {
            refetchExpressions.push(prop.name);
          }
        }
      }
    }
  });

  const found: StringRefetch[] = [];
  const seen = new Set<ts.Node>();
  const collect = (expr: ts.Node) => {
    // Object entries (`{ query: DOCUMENT, variables }`) carry documents, not names.
    if (seen.has(expr) || ts.isObjectLiteralExpression(expr)) return;
    seen.add(expr);
    if (ts.isIdentifier(expr)) {
      const declared = variables.get(expr.text);
      if (declared) collect(declared);
      return;
    }
    if (ts.isArrayLiteralExpression(expr)) {
      for (const element of expr.elements) {
        if (isStringLiteral(element)) {
          found.push({
            name: element.text,
            location: `${fileName}:${getLine(sourceFile, element)}`,
          });
        }
      }
    }
    // Look inside wrappers such as `as const`, spreads and `refetchQueries: () => [...]`.
    ts.forEachChild(expr, collect);
  };
  refetchExpressions.forEach(collect);
  return found;
}

/**
 * Operation names of the entries of an exported array of query documents, such as
 * `export const QUERIES = [GET_PAGE, GET_OTHER]`. Each identifier is resolved with the
 * TypeScript checker (following imports and re-exports) to the gql`...` template that
 * defines it, so the result reflects the operation names Apollo sees at runtime.
 * String literal entries are returned as-is.
 */
export function resolveDocumentArrayNames(fileName: string, exportName: string): StringRefetch[] {
  const configPath = path.join(REPO_ROOT, 'configs/tsconfig.next.json');
  const config = ts.getParsedCommandLineOfConfigFile(
    configPath,
    {},
    {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
        throw new Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'));
      },
    }
  );
  if (!config) throw new Error(`Unable to read ${configPath}`);
  const program = ts.createProgram([fileName], { ...config.options, noEmit: true });
  const checker = program.getTypeChecker();
  const sourceFile = program.getSourceFile(fileName);
  if (!sourceFile) throw new Error(`Unable to load ${fileName}`);

  let array: ts.ArrayLiteralExpression | undefined;
  visit(sourceFile, (node) => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === exportName &&
      node.initializer
    ) {
      const initializer = skipTypeWrappers(node.initializer);
      if (ts.isArrayLiteralExpression(initializer)) array = initializer;
    }
  });
  if (!array) throw new Error(`${exportName} is not an array literal in ${fileName}`);

  const relativePath = path.relative(REPO_ROOT, fileName);
  return array.elements.map((entry) => {
    const element = skipTypeWrappers(entry);
    const location = `${relativePath}:${getLine(sourceFile, element)}`;
    if (isStringLiteral(element)) return { name: element.text, location };

    let symbol = checker.getSymbolAtLocation(element);
    if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
    const declaration = symbol?.valueDeclaration;
    const initializer =
      declaration && ts.isVariableDeclaration(declaration) && declaration.initializer
        ? skipTypeWrappers(declaration.initializer)
        : undefined;
    if (!initializer || !isGqlTemplate(initializer)) {
      throw new Error(
        `${location}: ${element.getText()} does not resolve to a gql\`...\` document`
      );
    }
    const operations = getTemplateOperations(initializer);
    if (operations.length !== 1) {
      throw new Error(`${location}: ${element.getText()} must define exactly one named operation`);
    }
    return { name: operations[0].name, location };
  });
}
