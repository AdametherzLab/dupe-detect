import { randomUUID } from "crypto";
import type { FunctionFingerprint, DuplicateCluster, ClusterReport, SimilarityScore, FunctionHash } from "./types.js";
import { createSimilarityScore } from "./types.js";

/**
 * Groups function fingerprints into duplication clusters using exact structural hashing
 * followed by Jaccard similarity for near-duplicate detection.
 * @param fingerprints - Array of function fingerprints to analyze
 * @param similarityThreshold - Minimum similarity (0.0–1.0) for near-duplicate grouping
 * @returns Ranked cluster report with severity assessments and savings calculations
 * @example
 * const report = generateClusters(fingerprints, createSimilarityScore(0.85));
 */
export function generateClusters(
  fingerprints: readonly FunctionFingerprint[],
  similarityThreshold: SimilarityScore
): ClusterReport {
  if (fingerprints.length === 0) {
    return { clusters: [], totalPotentialSavings: 0, summary: "No functions detected" };
  }

  const clusters: DuplicateCluster[] = [];
  const processedHashes = new Set<FunctionHash>();

  // Phase 1: Exact hash bucketing for identical structures
  const hashBuckets = new Map<FunctionHash, FunctionFingerprint[]>();
  for (const fp of fingerprints) {
    const bucket = hashBuckets.get(fp.hash) ?? [];
    bucket.push(fp);
    hashBuckets.set(fp.hash, bucket);
  }

  for (const [hash, group] of hashBuckets) {
    if (group.length > 1) {
      clusters.push(buildCluster(group, 1.0, 1.0));
      processedHashes.add(hash);
    }
  }

  // Phase 2: Near-duplicate detection on remaining fingerprints
  const remaining = fingerprints.filter(fp => !processedHashes.has(fp.hash));
  clusters.push(...detectNearDuplicateClusters(remaining, similarityThreshold));

  const ranked = rankClusters(clusters);
  const totalSavings = ranked.reduce((sum, c) => sum + c.totalLinesSaved, 0);

  return {
    clusters: ranked,
    totalPotentialSavings: totalSavings,
    summary: `Found ${ranked.length} duplication clusters with ${totalSavings} lines savable`
  };
}

function buildCluster(
  members: FunctionFingerprint[],
  avgSim: number,
  minSim: number
): DuplicateCluster {
  const count = members.length;
  const lineCounts = members.map(m => m.lineCount);
  const maxLines = Math.max(...lineCounts);
  const totalLines = lineCounts.reduce((a, b) => a + b, 0);
  const savings = totalLines - maxLines;

  const severity: DuplicateCluster["severity"] = (() => {
    if (count >= 10 || savings >= 200) return "critical";
    if (count >= 5 || savings >= 100) return "high";
    if (count >= 3 || savings >= 20) return "medium";
    return "low";
  })();

  return {
    id: randomUUID(),
    fingerprints: members,
    averageSimilarity: createSimilarityScore(Math.min(1, Math.max(0, avgSim))),
    minSimilarity: createSimilarityScore(Math.min(1, Math.max(0, minSim))),
    suggestedUtilityName: extractCommonToken(members),
    totalLinesSaved: savings,
    occurrenceCount: count,
    severity: severity
  };
}

function detectNearDuplicateClusters(
  candidates: FunctionFingerprint[],
  threshold: SimilarityScore
): DuplicateCluster[] {
  const clusters: DuplicateCluster[] = [];
  const visited = new Set<number>();

  for (let i = 0; i < candidates.length; i++) {
    if (visited.has(i)) continue;
    const group = [candidates[i]];
    visited.add(i);

    for (let j = i + 1; j < candidates.length; j++) {
      if (visited.has(j)) continue;
      if (calculateJaccard(candidates[i], candidates[j]) >= threshold) {
        group.push(candidates[j]);
        visited.add(j);
      }
    }

    if (group.length > 1) {
      // Compute precise similarity metrics for the cluster
      let totalSim = 0;
      let minSim = 1;
      let pairs = 0;
      for (let a = 0; a < group.length; a++) {
        for (let b = a + 1; b < group.length; b++) {
          const s = calculateJaccard(group[a], group[b]);
          totalSim += s;
          minSim = Math.min(minSim, s);
          pairs++;
        }
      }
      clusters.push(buildCluster(group, pairs > 0 ? totalSim / pairs : 1, pairs > 0 ? minSim : 1));
    }
  }

  return clusters;
}

function calculateJaccard(a: FunctionFingerprint, b: FunctionFingerprint): number {
  if (!a.normalizedSource || !b.normalizedSource) return 0;
  const tokensA = new Set(a.normalizedSource.split(/\W+/).filter(Boolean));
  const tokensB = new Set(b.normalizedSource.split(/\W+/).filter(Boolean));
  if (tokensA.size === 0 && tokensB.size === 0) return 1;
  if (tokensA.size === 0 || tokensB.size === 0) return 0;
  const intersection = new Set([...tokensA].filter(x => tokensB.has(x)));
  return intersection.size / (tokensA.size + tokensB.size - intersection.size);
}

function extractCommonToken(fingerprints: FunctionFingerprint[]): string {
  const counts = new Map<string, number>();
  const stopWords = new Set(["get", "set", "handle", "process", "create", "update", "delete", "fetch", "load", "save", "parse", "format", "convert"]);
  
  for (const fp of fingerprints) {
    const words = fp.functionName
      .replace(/([A-Z])/g, " $1")
      .replace(/[_-]/g, " ")
      .toLowerCase()
      .split(/\s+/)
      .filter(w => w.length > 2 && !stopWords.has(w));
    
    for (const w of words) {
      counts.set(w, (counts.get(w) || 0) + 1);
    }
  }

  let best = "utility";
  let max = 0;
  for (const [word, count] of counts) {
    if (count > max) {
      max = count;
      best = word;
    }
  }
  return best === "utility" ? "sharedUtility" : best + "Helper";
}

function rankClusters(clusters: DuplicateCluster[]): DuplicateCluster[] {
  return [...clusters].sort((a, b) => {
    if (b.occurrenceCount !== a.occurrenceCount) return b.occurrenceCount - a.occurrenceCount;
    return b.totalLinesSaved - a.totalLinesSaved;
  });
}