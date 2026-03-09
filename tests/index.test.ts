import { describe, it, expect } from "bun:test";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import { scanProject, generateClusters } from "../src/index.ts";

describe("dupe-detect public API", () => {
  it("scanProject identifies duplicate functions in fixture directory", async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "dupe-detect-test-"));
    
    try {
      const file1 = path.join(tempDir, "utils.ts");
      const file2 = path.join(tempDir, "helpers.ts");
      
      fs.writeFileSync(file1, `
function calculateTotal(price: number, tax: number): number {
  const subtotal = price * tax;
  return subtotal;
}
`);
      
      fs.writeFileSync(file2, `
function calculateTotal(amount: number, rate: number): number {
  const result = amount * rate;
  return result;
}
`);
      
      const result = await scanProject(createFilePath(tempDir), [], 1);
      
      expect(result.fingerprintsFound).toBe(2);
      expect(result.clusters.length).toBe(1);
      expect(result.clusters[0].occurrenceCount).toBe(2);
      expect(result.clusters[0].totalLinesSaved).toBe(2);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("scanProject throws error for non-existent directory", async () => {
    const nonExistentPath = path.join(os.tmpdir(), "does-not-exist-" + Date.now());
    
    await expect(
      scanProject(createFilePath(nonExistentPath), [], 3)
    ).rejects.toThrow(/does not exist/);
  });

  it("generateClusters with threshold 1.0 groups only exact duplicates", () => {
    const hash = createFunctionHash("a1b2c3d4");
    const loc1: SourceLocation = { 
      filePath: createFilePath(path.join("src", "a.ts")), 
      line: 1, 
      column: 0 
    };
    const loc2: SourceLocation = { 
      filePath: createFilePath(path.join("src", "b.ts")), 
      line: 10, 
      column: 4 
    };
    
    const fp1: FunctionFingerprint = {
      hash,
      location: loc1,
      functionName: "formatData",
      parameterCount: 2,
      lineCount: 5,
      complexityScore: 1,
      normalizedSource: "const $0 = $1 + $2 return $0"
    };
    
    const fp2: FunctionFingerprint = {
      hash,
      location: loc2,
      functionName: "formatData",
      parameterCount: 2,
      lineCount: 5,
      complexityScore: 1,
      normalizedSource: "const $0 = $1 + $2 return $0"
    };
    
    const report = generateClusters([fp1, fp2], createSimilarityScore(1.0));
    
    expect(report.clusters.length).toBe(1);
    expect(report.clusters[0].averageSimilarity).toBe(1.0);
    expect(report.clusters[0].minSimilarity).toBe(1.0);
    expect(report.totalPotentialSavings).toBe(5);
  });

  it("generateClusters with threshold 0.8 groups near-identical functions", () => {
    const hash1 = createFunctionHash("abc123");
    const hash2 = createFunctionHash("def456");
    
    const fp1: FunctionFingerprint = {
      hash: hash1,
      location: { filePath: createFilePath("/tmp/a.ts"), line: 1, column: 0 },
      functionName: "compute",
      parameterCount: 2,
      lineCount: 3,
      complexityScore: 1,
      normalizedSource: "const $0 = $1 + $2 return $0"
    };
    
    const fp2: FunctionFingerprint = {
      hash: hash2,
      location: { filePath: createFilePath("/tmp/b.ts"), line: 1, column: 0 },
      functionName: "compute",
      parameterCount: 2,
      lineCount: 3,
      complexityScore: 1,
      normalizedSource: "const $0 = $1 * $2 return $0"
    };
    
    const report = generateClusters([fp1, fp2], createSimilarityScore(0.8));
    
    expect(report.clusters.length).toBe(1);
    expect(report.clusters[0].minSimilarity).toBeCloseTo(0.833, 2);
    expect(report.clusters[0].averageSimilarity).toBeCloseTo(0.833, 2);
  });

  it("generateClusters returns empty clusters for single fingerprint", () => {
    const fp: FunctionFingerprint = {
      hash: createFunctionHash("unique"),
      location: { filePath: createFilePath("/tmp/single.ts"), line: 1, column: 0 },
      functionName: "uniqueFunction",
      parameterCount: 0,
      lineCount: 10,
      complexityScore: 2,
      normalizedSource: "if ($0) return $1 else return $2"
    };
    
    const report = generateClusters([fp], createSimilarityScore(0.85));
    
    expect(report.clusters.length).toBe(0);
    expect(report.totalPotentialSavings).toBe(0);
    expect(report.summary).toContain("No functions detected");
  });
});