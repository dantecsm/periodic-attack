import { readFileSync } from 'fs';
import { join } from 'path';

// 全局配置：最大分析周期
const MAX_PERIOD = 32;

/**
 * 计算基于完全匹配的自相关系数
 * 适用于密码学密钥周期分析
 * @param bytes 原始字节数组
 * @param lag 延迟量（移位距离）
 * @returns 匹配率（0 到 1 之间）
 */
function calculateAutocorrelation(bytes: number[], lag: number): number {
  const n = bytes.length - lag;
  if (n <= 0) return 0;

  // 统计完全匹配的次数
  let matches = 0;
  for (let i = 0; i < n; i++) {
    if (bytes[i] === bytes[i + lag]) {
      matches++;
    }
  }

  // 返回匹配率
  return matches / n;
}

/**
 * 使用自相关方法分析密钥周期（基于完全匹配统计）
 * @param input 文件路径或字节数组
 * @param maxPeriod 尝试分析的最大周期长度
 * @returns 分析结果列表，包含周期长度和对应的匹配率
 */
function analyzeAutocorrelation(
  input: string | number[],
  maxPeriod: number = MAX_PERIOD
): Array<[number, number]> {
  let bytes: number[];
  if (typeof input === 'string') {
    const data = readFileSync(input);
    bytes = Array.from(data);
  } else {
    bytes = input;
  }

  const results: Array<[number, number]> = [];

  console.log(`正在分析周期 1 到 ${maxPeriod}...`);

  for (let lag = 1; lag <= maxPeriod; lag++) {
    const corr = calculateAutocorrelation(bytes, lag);
    results.push([lag, corr]);
  }

  return results;
}

/**
 * 找局部峰值（自相关系数的局部极大值）
 * 提高阈值以过滤掉低匹配率的假峰值
 */
function findLocalPeaks(results: Array<[number, number]>): number[] {
  const peaks: number[] = [];
  
  for (let i = 1; i < results.length - 1; i++) {
    const current = results[i][1];
    const prev = results[i - 1][1];
    const next = results[i + 1][1];
    
    // 当前点比前后都高，且匹配率达到显著水平（> 0.01）
    // 随机数据的期望匹配率约为 1/256 ≈ 0.0039
    // 真实密钥周期应该显著高于这个值
    if (current > prev && current > next && current > 0.01) {
      peaks.push(results[i][0]);
    }
  }
  
  return peaks;
}

/**
 * 倍数分析：过滤掉倍数周期
 */
function filterBasePeriods(peaks: number[], results: Map<number, number>): number[] {
  const baseCandidates: number[] = [];
  
  for (const period of peaks) {
    // 检查是否有更小的周期（在 peaks 中）能整除当前周期
    const hasDivisor = peaks.some(p => 
      p < period && period % p === 0 && results.get(p)! > 0.01
    );
    
    if (!hasDivisor) {
      baseCandidates.push(period);
    }
  }
  
  return baseCandidates;
}

/**
 * 计算置信度
 */
function calculateConfidence(period: number, matchRate: number, maxMatch: number): number {
  // 归一化匹配率 (0-1)
  const normalizedMatch = matchRate / maxMatch;
  
  // 周期越小越可能 (0-1)
  const sizeFactor = Math.min(MAX_PERIOD / period, 1);
  
  // 综合置信度：匹配率占 70%，周期大小占 30%
  return normalizedMatch * 0.7 + sizeFactor * 0.3;
}

/**
 * 生成匹配率的频率图
 */
function printAutocorrGraph(results: Array<[number, number]>) {
  // 找出最大匹配率用于缩放
  const maxMatch = Math.max(...results.map(r => r[1]));
  
  console.log('\n--- 自相关匹配率频率图 ---');
  for (const [period, match] of results) {
    // 计算条形长度，最大 50 个字符
    const barLength = Math.round((match / maxMatch) * 50);
    const bar = '#'.repeat(barLength);
    console.log(`${period.toString().padStart(2)}: ${match.toFixed(3)}  ${bar}`);
  }
}

// --- 主程序 ---

const __dirname = import.meta.dirname;
const filePath = join(__dirname, '..', 'data', 'yst00123.ybn');

// === 步骤 1：自相关计算 ===
const candidates = analyzeAutocorrelation(filePath, MAX_PERIOD);

// 打印频率图（按周期顺序显示）
const sortedByPeriod = [...candidates].sort((a, b) => a[0] - b[0]);
printAutocorrGraph(sortedByPeriod);

// === 步骤 2：识别局部峰值 ===
const peaks = findLocalPeaks(sortedByPeriod);
console.log(`\n发现峰值周期: ${peaks.join(', ') || '无'}`);

// === 步骤 3：分析倍数关系，找出基周期 ===
const matchMap = new Map(candidates);
const baseCandidates = filterBasePeriods(peaks, matchMap);
console.log(`基周期候选: ${baseCandidates.join(', ') || '无'}`);

// === 步骤 4：综合评分和排序 ===
const maxMatch = Math.max(...candidates.map(r => r[1]));

// 如果没有找到基周期，使用所有峰值
const finalCandidates = baseCandidates.length > 0 ? baseCandidates : peaks;

if (finalCandidates.length > 0) {
  const scored = finalCandidates.map(period => ({
    period,
    match: matchMap.get(period)!,
    confidence: calculateConfidence(period, matchMap.get(period)!, maxMatch)
  }));

  // 按置信度降序排序
  scored.sort((a, b) => b.confidence - a.confidence);

  console.log('\n--- 最终候选周期（按置信度排序）---');
  for (const { period, match, confidence } of scored) {
    console.log(`周期 ${period}: 匹配率=${match.toFixed(5)}, 置信度=${confidence.toFixed(3)}`);
  }

  console.log(`\n最可能的周期是: ${scored[0].period}`);
} else {
  console.log(`\n最可能的周期是: 0 或 1`);
}
