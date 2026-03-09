[![CI](https://github.com/AdametherzLab/dupe-detect/actions/workflows/ci.yml/badge.svg)](https://github.com/AdametherzLab/dupe-detect/actions) [![TypeScript](https://img.shields.io/badge/TypeScript-strict-blue)](https://www.typescriptlang.org/) [![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

# 🔍 dupe-detect

## ✨ Features

- ✅ **AST-Based Detection**: Uses ts-morph to fingerprint function bodies by structure, not text
- ✅ **Smart Clustering**: Groups near-duplicates using Jaccard similarity on normalized AST nodes
- ✅ **Ranked Reports**: Prioritizes duplication hotspots by line-count savings and severity
- ✅ **Auto-Extract**: Generates shared utility modules with suggested names and unified parameters
- ✅ **CI-Ready**: Exit codes for pre-commit hooks and GitHub Actions integration

## 📦 Installation

```bash
npm install @adametherzlab/dupe-detect
# or
bun add @adametherzlab/dupe-detect
```

## 🚀 Quick Start

**CLI:**
```bash
npx @adametherzlab/dupe-detect --source ./src --threshold 0.85 --format console
```

**Programmatic:**
```typescript
// REMOVED external import: import { scanProject, generateClusters, createFilePath, createSimilarityScore } from '@adametherzlab/dupe-detect';

const { fingerprints } = await scanProject(createFilePath("./src"), ["**/*.test.ts"], 3);
const report = generateClusters(fingerprints, createSimilarityScore(0.85));
console.log(`Found ${report.clusters.length} duplication clusters`);
```

## 📚 API Reference

### `scanProject(sourceDir, excludePatterns, minLines)`
- **@param** `sourceDir` - `FilePath` (use `createFilePath()`) - Absolute path to source root
- **@param** `excludePatterns` - `string[]` - Glob patterns to ignore (e.g., `["node_modules"]`)
- **@param** `minLines` - `number` - Minimum function body lines to analyze (filters trivial getters)
- **@returns** `Promise<ScanResult>` - Fingerprints and file metadata
- **@example** `const result = await scanProject(createFilePath("./src"), [], 3);`

### `generateClusters(fingerprints, similarityThreshold)`
- **@param** `fingerprints` - `FunctionFingerprint[]` - Output from `scanProject`
- **@param** `similarityThreshold` - `SimilarityScore` (use `createSimilarityScore()`) - 0.0 to 1.0
- **@returns** `ClusterReport` - Ranked clusters with severity and line savings
- **@example** `const report = generateClusters(fps, createSimilarityScore(0.85));`

### `runCli(argv?)`
- **@param** `argv` - `string[]` - Command line args (defaults to `process.argv.slice(2)`)
- **@returns** `Promise<void>` - Exits with code 1 if duplicates found
- **@example** `await runCli(["--source", "./src", "--json"]);`

### Branded Type Creators

**createFilePath(rawPath)** - Validates and brands a file path string
**createSimilarityScore(score)** - Validates score is 0.0–1.0 and finite
**createFunctionHash(hash)** - Validates non-empty hash string

### Core Types

- `FilePath` - Branded absolute path string
- `FunctionFingerprint` - AST structure hash with metadata
- `DuplicateCluster` - Group of similar functions with suggested utility name
- `ScanResult` - Complete scan output
- `ClusterReport` - Final analysis with ranked hotspots

## 🔧 Advanced Usage

### CLI Flags

| Flag | Description | Default |
|------|-------------|---------|
| `--source` | Source directory path | `./src` |
| `--threshold` | Similarity threshold (0.0–1.0) | `0.85` |
| `--format` | Output format: `console`, `json`, `markdown`, `html` | `console` |
| `--output` | Write report to file path | stdout |
| `--extract` | Auto-generate utility files (requires `--output-dir`) | false |
| `--output-dir` | Directory for extracted utilities | - |
| `--min-lines` | Minimum function lines to analyze | `3` |

### Why Structural Hashing?

### Output Formats

**Console**: Human-readable table with severity icons (🔴 High, 🟡 Medium, 🟢 Low)
**JSON**: Machine-readable with full fingerprint data for custom tooling
**Markdown**: GitHub-friendly tables for PR comments
**HTML**: Interactive report with collapsible code blocks

### Interpreting Reports

Each cluster shows:
- **Suggested Name**: AI-generated utility name (e.g., `normalizeUserInput`)
- **Instances**: File locations and line ranges