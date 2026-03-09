/**
 * Branded type for validated absolute file system paths.
 * Prevents accidental mixing of raw strings with validated paths.
 */
export type FilePath = string & { readonly __brand: 'FilePath' };

/**
 * Branded type for structural function hashes.
 * Represents a normalized cryptographic hash of the function body structure.
 */
export type FunctionHash = string & { readonly __brand: 'FunctionHash' };

/**
 * Similarity score between 0.0 and 1.0 representing structural equivalence.
 * 1.0 indicates identical structure, 0.0 indicates completely different.
 */
export type SimilarityScore = number & { readonly __brand: 'SimilarityScore' };

/**
 * Physical location of a code element in the codebase.
 */
export interface SourceLocation {
  /** Absolute file path */
  readonly filePath: FilePath;
  /** 1-based line number */
  readonly line: number;
  /** 0-based column index */
  readonly column: number;
}

/**
 * Structural fingerprint of a scanned function or method.
 * Captures normalized metadata for duplicate detection.
 */
export interface FunctionFingerprint {
  /** Cryptographic hash of normalized function structure */
  readonly hash: FunctionHash;
  /** Source location for reporting */
  readonly location: SourceLocation;
  /** Function name (or 'anonymous' if unnamed) */
  readonly functionName: string;
  /** Number of parameters in the function signature */
  readonly parameterCount: number;
  /** Lines of code in the function body (excluding signature and braces) */
  readonly lineCount: number;
  /** Cyclomatic complexity estimate (1 for linear functions) */
  readonly complexityScore: number;
  /** Normalized source text for debugging comparison */
  readonly normalizedSource?: string;
}

/**
 * Cluster of structurally similar functions representing a duplication hotspot.
 */
export interface DuplicateCluster {
  /** Unique cluster identifier (UUID format) */
  readonly id: string;
  /** All function instances in this cluster */
  readonly fingerprints: readonly FunctionFingerprint[];
  /** Average pairwise similarity across all members (0.0 - 1.0) */
  readonly averageSimilarity: SimilarityScore;
  /** Lowest similarity in the cluster (weakest link) */
  readonly minSimilarity: SimilarityScore;
  /** Recommended name for the extracted utility function */
  readonly suggestedUtilityName: string;
  /** Estimated total lines saved if all instances refactored */
  readonly totalLinesSaved: number;
  /** Number of duplicate occurrences */
  readonly occurrenceCount: number;
  /** Severity based on occurrence count and lines saved */
  readonly severity: 'low' | 'medium' | 'high' | 'critical';
}

/**
 * Complete output from a single scan operation.
 */
export interface ScanResult {
  /** Files successfully parsed and analyzed */
  readonly scannedFiles: readonly FilePath[];
  /** Total functions identified across all files */
  readonly fingerprintsFound: number;
  /** Detected duplication clusters, sorted by severity descending */
  readonly clusters: readonly DuplicateCluster[];
  /** ISO 8601 timestamp of scan completion */
  readonly timestamp: string;
  /** Wall-clock duration of scan in milliseconds */
  readonly durationMs: number;
}

/**
 * Final formatted report ready for output or display.
 */
export interface ClusterReport {
  /** Clusters ranked by potential impact (lines saved × occurrences) */
  readonly clusters: readonly DuplicateCluster[];
  /** Aggregate lines of code that could be eliminated */
  readonly totalPotentialSavings: number;
  /** Brief human-readable summary of findings */
  readonly summary: string;
  /** Destination path if report was written to disk */
  readonly outputPath?: FilePath;
}

/**
 * Supported output formats for CLI reporting.
 */
export type OutputFormat = 'json' | 'markdown' | 'html' | 'console';

/**
 * Configuration options for the CLI and programmatic API.
 */
export interface CliOptions {
  /** Root directory to scan for TypeScript files */
  readonly sourceDir: FilePath;
  /** Glob patterns to exclude from scanning */
  readonly excludePatterns: readonly string[];
  /** Minimum similarity to flag as duplicate (0.0 - 1.0) */
  readonly similarityThreshold: SimilarityScore;
  /** Minimum function body lines to consider (filters getters/setters) */
  readonly minLines: number;
  /** Output format for the generated report */
  readonly outputFormat: OutputFormat;
  /** Optional path to JSON configuration file */
  readonly configPath?: FilePath;
  /** Include test files (*.spec.ts, *.test.ts) in analysis */
  readonly includeTests: boolean;
  /** Write report to file instead of stdout */
  readonly outputFile?: FilePath;
}

/**
 * Creates a validated FilePath branded type.
 * @param rawPath - Raw string path to validate
 * @returns Branded FilePath
 * @throws {TypeError} If path is not a non-empty string
 */
export function createFilePath(rawPath: string): FilePath {
  if (typeof rawPath !== 'string' || rawPath.length === 0) {
    throw new TypeError('FilePath must be a non-empty string');
  }
  return rawPath as FilePath;
}

/**
 * Creates a validated SimilarityScore branded type.
 * @param score - Raw similarity value
 * @returns Branded SimilarityScore
 * @throws {RangeError} If score is outside 0.0-1.0 range or not finite
 */
export function createSimilarityScore(score: number): SimilarityScore {
  if (!Number.isFinite(score) || score < 0 || score > 1) {
    throw new RangeError('SimilarityScore must be between 0.0 and 1.0');
  }
  return score as SimilarityScore;
}

/**
 * Creates a FunctionHash branded type.
 * @param hash - Raw hash string from structural analysis
 * @returns Branded FunctionHash
 * @throws {TypeError} If hash is empty or not a string
 */
export function createFunctionHash(hash: string): FunctionHash {
  if (typeof hash !== 'string' || hash.length === 0) {
    throw new TypeError('FunctionHash must be a non-empty string');
  }
  return hash as FunctionHash;
}