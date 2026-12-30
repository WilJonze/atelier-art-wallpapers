import path from 'node:path';
import process from 'node:process';
import ts from 'typescript';

const projectRoot = process.cwd();
const configPath = ts.findConfigFile(projectRoot, ts.sys.fileExists, 'tsconfig.json');

if (!configPath) {
  console.error('Could not find tsconfig.json');
  process.exit(1);
}

const configFile = ts.readConfigFile(configPath, ts.sys.readFile);
if (configFile.error) {
  console.error(ts.flattenDiagnosticMessageText(configFile.error.messageText, '\n'));
  process.exit(1);
}

const parsed = ts.parseJsonConfigFileContent(
  configFile.config,
  ts.sys,
  path.dirname(configPath)
);

const program = ts.createProgram({
  rootNames: parsed.fileNames,
  options: parsed.options,
});
const checker = program.getTypeChecker();

function formatTagComment(comment) {
  if (!comment) return '';
  if (typeof comment === 'string') return comment.trim();
  return comment.map((part) => part.text).join('').trim();
}

function getDeprecatedMessageFromTags(tags) {
  for (const tag of tags) {
    if (tag.name === 'deprecated') {
      return formatTagComment(tag.text) || 'Deprecated API';
    }
  }
  return null;
}

function getSymbolDeprecatedMessage(symbol) {
  if (!symbol) return null;

  const direct = getDeprecatedMessageFromTags(symbol.getJsDocTags(checker));
  if (direct) return direct;

  if ((symbol.flags & ts.SymbolFlags.Alias) !== 0) {
    const aliased = checker.getAliasedSymbol(symbol);
    if (aliased && aliased !== symbol) {
      const aliasedMsg = getDeprecatedMessageFromTags(aliased.getJsDocTags(checker));
      if (aliasedMsg) return aliasedMsg;
    }
  }

  return null;
}

function isDeclarationIdentifier(node) {
  const parent = node.parent;
  if (!parent) return false;
  if (
    (ts.isVariableDeclaration(parent) ||
      ts.isFunctionDeclaration(parent) ||
      ts.isParameter(parent) ||
      ts.isPropertyDeclaration(parent) ||
      ts.isPropertySignature(parent) ||
      ts.isMethodDeclaration(parent) ||
      ts.isMethodSignature(parent) ||
      ts.isInterfaceDeclaration(parent) ||
      ts.isTypeAliasDeclaration(parent) ||
      ts.isClassDeclaration(parent) ||
      ts.isEnumDeclaration(parent) ||
      ts.isEnumMember(parent) ||
      ts.isTypeParameterDeclaration(parent) ||
      ts.isImportClause(parent) ||
      ts.isNamespaceImport(parent) ||
      ts.isPropertyAssignment(parent)) &&
    parent.name === node
  ) {
    return true;
  }
  if (ts.isImportSpecifier(parent) && parent.name === node && parent.propertyName) {
    return true;
  }
  if (ts.isPropertyAccessExpression(parent) && parent.name === node) {
    return false;
  }
  return false;
}

function isReactNativeAlertReceiver(expr) {
  let symbol = checker.getSymbolAtLocation(expr);
  if (!symbol) return false;
  if ((symbol.flags & ts.SymbolFlags.Alias) !== 0) {
    symbol = checker.getAliasedSymbol(symbol);
  }
  const declarations = symbol?.getDeclarations() ?? [];
  return declarations.some((decl) => {
    const fileName = decl.getSourceFile().fileName;
    return fileName.includes('react-native') && symbol.getName() === 'Alert';
  });
}

function isExpoImageTag(tagName) {
  let symbol = checker.getSymbolAtLocation(tagName);
  if (!symbol) return false;
  if ((symbol.flags & ts.SymbolFlags.Alias) !== 0) {
    symbol = checker.getAliasedSymbol(symbol);
  }
  const declarations = symbol?.getDeclarations() ?? [];
  return declarations.some((decl) => {
    const fileName = decl.getSourceFile().fileName;
    return fileName.includes('expo-image') && symbol.getName() === 'Image';
  });
}

function hasRawUriProperty(expr) {
  const unwrapped = ts.isParenthesizedExpression(expr) ? expr.expression : expr;
  if (!ts.isObjectLiteralExpression(unwrapped)) return false;
  return unwrapped.properties.some((prop) => {
    if (!ts.isPropertyAssignment(prop) && !ts.isShorthandPropertyAssignment(prop)) {
      return false;
    }
    return ts.isIdentifier(prop.name) && prop.name.text === 'uri';
  });
}

const findings = [];
const seenKeys = new Set();
let checkedFiles = 0;

function recordFinding(sourceFile, node, name, reason) {
  const { line, character } = sourceFile.getLineAndCharacterOfPosition(
    node.getStart(sourceFile)
  );
  const relPath = path.relative(projectRoot, sourceFile.fileName);
  const key = `${relPath}:${line + 1}:${character + 1}:${name}`;
  if (seenKeys.has(key)) return;
  seenKeys.add(key);
  findings.push({ relPath, line: line + 1, col: character + 1, name, reason });
}

for (const sourceFile of program.getSourceFiles()) {
  if (sourceFile.isDeclarationFile) continue;
  const relPath = path.relative(projectRoot, sourceFile.fileName);
  if (relPath.startsWith('node_modules') || relPath.startsWith('..')) continue;
  checkedFiles += 1;

  function visit(node) {
    if (
      relPath.startsWith('src/') &&
      (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      isExpoImageTag(node.tagName)
    ) {
      for (const prop of node.attributes.properties) {
        if (!ts.isJsxAttribute(prop) || !ts.isIdentifier(prop.name)) continue;
        const propName = prop.name.text;
        if (propName !== 'source' && propName !== 'placeholder') continue;
        if (!prop.initializer || !ts.isJsxExpression(prop.initializer) || !prop.initializer.expression) {
          continue;
        }
        const expr = prop.initializer.expression;
        const candidateExprs = ts.isConditionalExpression(expr)
          ? [expr.whenTrue, expr.whenFalse]
          : [expr];
        for (const candidate of candidateExprs) {
          if (hasRawUriProperty(candidate)) {
            recordFinding(
              sourceFile,
              prop,
              `Image.${propName}={{ uri }}`,
              'Use buildArtworkImageSource(uri, Platform.OS === "web") from src/packages/catalog so Android sends compatible headers (prevents AIC IIIF HTTP 403).'
            );
          }
        }
      }
    }

    if (ts.isCallExpression(node)) {
      if (
        relPath.startsWith('src/') &&
        ts.isPropertyAccessExpression(node.expression) &&
        node.expression.name.text === 'alert' &&
        isReactNativeAlertReceiver(node.expression.expression)
      ) {
        recordFinding(
          sourceFile,
          node.expression,
          'Alert.alert',
          'Alert.alert silently no-ops on Web — use an inline error banner or toast instead.'
        );
      }

      const signature = checker.getResolvedSignature(node);
      if (signature) {
        const msg = getDeprecatedMessageFromTags(signature.getJsDocTags());
        if (msg) {
          const targetNode = ts.isPropertyAccessExpression(node.expression)
            ? node.expression.name
            : node.expression;
          recordFinding(sourceFile, targetNode, targetNode.getText(sourceFile), msg);
        }
      }
    }

    if (ts.isIdentifier(node) && !isDeclarationIdentifier(node)) {
      const symbol = checker.getSymbolAtLocation(node);
      const msg = getSymbolDeprecatedMessage(symbol);
      if (msg) {
        recordFinding(sourceFile, node, node.text, msg);
      }
    }

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
}

if (findings.length > 0) {
  console.error(`✖ found ${findings.length} deprecated or disallowed API usage(s):`);
  for (const finding of findings) {
    console.error(
      `  ${finding.relPath}:${finding.line}:${finding.col} — ${finding.name}: ${finding.reason}`
    );
  }
  process.exit(1);
}

console.log(`✔ no deprecated or disallowed API usages found (${checkedFiles} files checked)`);
