import * as path from "path";
import * as fs from "fs";
import * as crypto from "crypto";
import type {
  FilePath,
  FunctionHash,
  FunctionFingerprint,
  ScanResult,
  DuplicateCluster,
  SourceLocation,
} from "./types.js";
import {
  createFilePath,
  createFunctionHash,
  createSimilarityScore,
} from "./types.js";

/**
 * djb2 string hash algorithm for fast structural fingerprinting.
 * @param input - Normalized source code string
 * @returns Hexadecimal hash string branded as FunctionHash
 */
function hashNormalizedSource(input: string): FunctionHash {
  let hash = 5381;
  for (let i = 0; i < input.length; i++) {
    hash = ((hash << 5) + hash) + input.charCodeAt(i);
  }
  return createFunctionHash((hash >>> 0).toString(16).padStart(8, "0"));
}

/**
 * Normalize function body by removing comments, standardizing whitespace,
 * and replacing identifiers with positional placeholders ($0, $1, etc.)
 * to ensure structurally identical code hashes the same regardless of naming.
 * @param source - Raw function body source code
 * @returns Normalized canonical form suitable for hashing
 */
function normalizeFunctionBody(source: string): string {
  let normalized = source
    .replace(/\/\*[\s\S]*?\*\//g, " ") // Remove multi-line comments
    .replace(/\/\/[^\n]*/g, " ") // Remove single-line comments
    .replace(/\s+/g, " ") // Standardize whitespace
    .trim();

  const identifierMap = new Map<string, string>();
  let counter = 0;

  // Replace identifiers with placeholders
  return normalized.replace(/\b[a-zA-Z_$][\w$]*\b/g, (match) => {
    // Keywords, numbers, and common literals are not replaced
    if (/^(if|else|for|while|do|switch|case|break|continue|return|function|const|let|var|new|this|true|false|null|undefined|try|catch|finally|throw|async|await|class|extends|super|import|export|from|default|typeof|instanceof|in|of|void|delete|interface|type|enum|readonly|private|protected|public|static|get|set)\b$/.test(match)) {
      return match;
    }
    if (/^\d+$/.test(match)) return match; // Numbers

    if (!identifierMap.has(match)) {
      identifierMap.set(match, `$${counter++}`);
    }
    return identifierMap.get(match)!;
  });
}

/**
 * Estimate cyclomatic complexity by counting control flow statements.
 * @param source - Function body source
 * @returns Complexity score (minimum 1)
 */
function estimateComplexity(source: string): number {
  const matches = source.match(/\b(if|else|for|while|do|switch|case|catch|\?|\|\||&&)\b/g);
  return (matches?.length ?? 0) + 1;
}

/**
 * Count non-empty lines in source code.
 * @param source - Code string
 * @returns Number of lines containing non-whitespace characters
 */
function countNonEmptyLines(source: string): number {
  return source.split("\n").filter(line => line.trim().length > 0).length;
}

/**
 * Extract function fingerprints from TypeScript source using brace-matching.
 * Note: This is a lightweight parser; braces inside template literals may
 * require full AST parsing for complete accuracy.
 * @param source - Full file source code
 * @param filePath - Absolute path for location reporting
 * @yields Function fingerprints found in the source
 */
function* extractFunctionFingerprints(
  source: string,
  filePath: FilePath,
): Generator<FunctionFingerprint> {
  const functionPatterns = [
    // function declaration
    { regex: /\bfunction\s+([a-zA-Z_$][\w$]*)\s*\([^)]*\)\s*\{/g, nameIndex: 1 },
    // arrow function or function expression assigned to a const/let/var
    { regex: /\b(?:const|let|var)\s+([a-zA-Z_$][\w$]*)\s*=\s*(?:async\s*)?\([^)]*\)\s*=>\s*\{/g, nameIndex: 1 },
    // method definition in a class or object literal (excluding property access like obj.method)
    { regex: /(?<!\.)\b([a-zA-Z_$][\w$]*)\s*\([^)]*\)\s*\{/g, nameIndex: 1 },
  ];

  for (const { regex, nameIndex } of functionPatterns) {
    let match;
    while ((match = regex.exec(source)) !== null) {
      const functionName = match[nameIndex] ?? "anonymous";
      const signatureStart = match.index;
      
      const braceStart = source.indexOf("{", signatureStart);
      if (braceStart === -1) continue;

      let braceDepth = 1;
      let pos = braceStart + 1;
      while (braceDepth > 0 && pos < source.length) {
        if (source[pos] === "{") braceDepth++;
        else if (source[pos] === "}") braceDepth--;
        pos++;
      }
      if (braceDepth !== 0) continue; // Mismatched braces, skip this one

      const body = source.substring(braceStart + 1, pos - 1);
      const normalized = normalizeFunctionBody(body);
      
      const linesBefore = source.substring(0, signatureStart).split("\n");
      const line = linesBefore.length; // 1-based line number
      const column = (linesBefore[linesBefore.length - 1]?.length ?? 0) + 1; // 1-based column number

      yield {
        hash: hashNormalizedSource(normalized),
        location: { filePath, line, column },
        functionName,
        parameterCount: (match[0].match(/,/g)?.length ?? 0) + (match[0].includes("()") ? 0 : 1), // Count commas + 1 for params, or 0 if empty parens
        lineCount: countNonEmptyLines(body),
        complexityScore: estimateComplexity(body),
        normalizedSource: normalized,
      };
    }
  }
}

/**
 * Recursively scan directory for TypeScript files, excluding matched patterns.
 * @param dir - Current directory to scan
 * @param rootDir - Project root for relative path calculation
 * @param excludePatterns - Simple glob patterns (* and ? supported)
 * @param scanned - Accumulator for found file paths
 */
function findTypeScriptFiles(
  dir: string,
  rootDir: string,
  excludePatterns: readonly string[],
  scanned: FilePath[],
): void {
  const entries = fs.readdirSync(dir, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    const relativePath = path.relative(rootDir, fullPath);

    const isExcluded = excludePatterns.some(pattern => {
      // Basic glob matching for * and ?
      if (pattern.includes("*") || pattern.includes("?")) {
        const regex = new RegExp(`^${pattern.replace(/\*/g, ".*").replace(/\?/g, ".")}$`);
        return regex.test(entry.name) || regex.test(relativePath);
      }
      // Exact match for file/directory name or relative path segment
      return entry.name === pattern || relativePath.includes(pattern);
    });

    if (isExcluded) continue;

    if (entry.isDirectory()) {
      findTypeScriptFiles(fullPath, rootDir, excludePatterns, scanned);
    } else if (entry.isFile() && /\.tsx?$/.test(entry.name)) {
      scanned.push(createFilePath(fullPath));
    }
  }
}

/**
 * Scan a TypeScript project directory for structurally duplicated functions.
 * @param sourceDir - Absolute path to directory containing TypeScript files
 * @param excludePatterns - Glob patterns for files/directories to exclude (e.g., ["node_modules", "*.test.ts"])
 * @param minLines - Minimum function body lines to include in analysis (filters trivial getters)
 * @returns Scan result containing fingerprints and duplicate clusters
 * @throws {Error} If sourceDir does not exist or is not a directory
 * @example
 * const result = await scanProject(
 *   createFilePath("/home/user/project/src"),
 *   ["node_modules", "*.spec.ts"],
 *   3
 * );
 */
export async function scanProject(
  sourceDir: FilePath,
  excludePatterns: readonly string[],
  minLines: number,
): Promise<ScanResult> {
  const startTime = performance.now();
  const absoluteSource = path.resolve(sourceDir);

  if (!fs.existsSync(absoluteSource)) {
    throw new Error(`Source directory does not exist: ${sourceDir}`);
  }
  if (!fs.statSync(absoluteSource).isDirectory()) {
    throw new TypeError(`Source path must be a directory: ${sourceDir}`);
  }

  const scannedFiles: FilePath[] = [];
  findTypeScriptFiles(absoluteSource, absoluteSource, excludePatterns, scannedFiles);

  const allFingerprints: FunctionFingerprint[] = [];
  
  for (const filePath of scannedFiles) {
    try {
      const content = fs.readFileSync(filePath, "utf-8");
      for (const fingerprint of extractFunctionFingerprints(content, filePath)) {
        if (fingerprint.lineCount >= minLines) {
          allFingerprints.push(fingerprint);
        }
      }
    } catch (error) {
      console.error(`Failed to process ${filePath}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  const hashGroups = new Map<FunctionHash, FunctionFingerprint[]>();
  for (const fp of allFingerprints) {
    const existing = hashGroups.get(fp.hash) ?? [];
    existing.push(fp);
    hashGroups.set(fp.hash, existing);
  }

  const clusters: DuplicateCluster[] = Array.from(hashGroups.entries())
    .filter(([_, group]) => group.length > 1)
    .map(([hash, fingerprints]) => {
      const linesPerFunction = fingerprints[0].lineCount;
      const occurrenceCount = fingerprints.length;
      const totalLinesSaved = linesPerFunction * (occurrenceCount - 1);
      
      let severity: "low" | "medium" | "high" | "critical";
      if (occurrenceCount > 5 || totalLinesSaved > 100) severity = "critical";
      else if (occurrenceCount > 3 || totalLinesSaved > 50) severity = "high";
      else if (occurrenceCount > 2) severity = "medium";
      else severity = "low";

      return {
        id: crypto.randomUUID(),
        fingerprints,
        averageSimilarity: createSimilarityScore(1.0), // Exact duplicates have 1.0 similarity
        minSimilarity: createSimilarityScore(1.0),     // Exact duplicates have 1.0 similarity
        suggestedUtilityName: `shared_${hash.substring(0, 8)}`,
        totalLinesSaved,
        occurrenceCount,
        severity,
      };
    })
    .sort((a, b) => b.totalLinesSaved - a.totalLinesSaved);

  return {
    scannedFiles,
    fingerprintsFound: allFingerprints.length,
    clusters,
    timestamp: new Date().toISOString(),
    durationMs: Math.round(performance.now() - startTime),
  };
}
}
}
}
}