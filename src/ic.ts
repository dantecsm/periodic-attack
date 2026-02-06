import { readFileSync } from 'fs';
import { join } from 'path';

/**
 * 计算一组字节的重合指数
 * IC = sum(f_i * (f_i - 1)) / (N * (N - 1))
 * 其中 f_i 是字节 i 的出现次数，N 是总字节数
 */
function calculateIC(bytes: number[]): number {
  const freq = new Array(256).fill(0);
  for (const b of bytes) {
    freq[b]++;
  }

  let sum = 0;
  const len = bytes.length;
  if (len < 2) return 0;

  for (const f of freq) {
    if (f > 1) {
      sum += f * (f - 1);
    }
  }

  return sum / (len * (len - 1));
}

/**
 * 方法 2：找局部极大值（峰值）
 * 识别相对峰值，而不是绝对最高值
 * 提高阈值以过滤掉低 IC 值的假峰值
 */
function findLocalPeaks(results: Array<[number, number]>): number[] {
  const peaks: number[] = [];
  
  for (let i = 1; i < results.length - 1; i++) {
    const current = results[i][1];
    const prev = results[i - 1][1];
    const next = results[i + 1][1];
    
    // 当前点比前后都高，且 IC 值达到显著水平（> 0.15）
    // 这样可以过滤掉像周期 2（IC=0.103）这样的低 IC 值峰值
    // 保留周期 4、8、12（IC > 0.20）这样的真正峰值
    if (current > prev && current > next && current > 0.15) {
      peaks.push(results[i][0]);
    }
  }
  
  return peaks;
}

/**
 * 方法 3：倍数分析
 * 判断基周期 vs 倍数周期
 * 原理：如果周期 A 是周期 B 的倍数，且 B 也有高 IC 值，则 A 可能是倍数周期
 */
function filterBasePeriods(peaks: number[], results: Map<number, number>): number[] {
  const baseCandidates: number[] = [];
  
  for (const period of peaks) {
    // 检查是否有更小的周期（在 peaks 中）能整除当前周期
    const hasDivisor = peaks.some(p => 
      p < period && period % p === 0 && results.get(p)! > 0.015
    );
    
    if (!hasDivisor) {
      baseCandidates.push(period);
    }
  }
  
  return baseCandidates;
}

/**
 * 方法 6：置信度排序
 * 综合考虑 IC 值和周期大小
 */
function calculateConfidence(period: number, icValue: number, maxIC: number): number {
  // 归一化 IC 值 (0-1)
  const normalizedIC = icValue / maxIC;
  
  // 周期越小越可能 (0-1，使用 MAX_PERIOD 作为参考)
  const sizeFactor = Math.min(MAX_PERIOD / period, 1);
  
  // 综合置信度：IC 占 70%，周期大小占 30%
  return normalizedIC * 0.7 + sizeFactor * 0.3;
}

/**
 * 使用重合指数方法分析密钥周期
 * @param input 文件路径或字节数组
 * @param maxPeriod 尝试分析的最大周期长度
 * @returns 分析结果列表，包含周期长度和对应的平均IC值
 */
function analyzeIC(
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

  for (let period = 1; period <= maxPeriod; period++) {
    // 将密文按周期切分为 period 组
    const groups: number[][] = Array.from({ length: period }, () => []);
    
    for (let i = 0; i < bytes.length; i++) {
      groups[i % period].push(bytes[i]);
    }

    // 计算每一组的 IC，然后取平均值
    let totalIC = 0;
    for (const g of groups) {
      totalIC += calculateIC(g);
    }

    const avgIC = totalIC / period;
    results.push([period, avgIC]);
  }

  // 按 IC 值降序排序，IC 越大，越可能是真实周期
  results.sort((a, b) => b[1] - a[1]);

  return results;
}

/**
 * 生成 IC 值的频率图
 */
function printICGraph(results: Array<[number, number]>) {
  // 找出最大 IC 值用于缩放
  const maxIC = Math.max(...results.map(r => r[1]));
  
  console.log('\n--- IC 值频率图 ---');
  for (const [period, ic] of results) {
    // 计算条形长度，最大 50 个字符
    const barLength = Math.round((ic / maxIC) * 50);
    const bar = '#'.repeat(barLength);
    console.log(`${period.toString().padStart(2)}: ${ic.toFixed(3)}  ${bar}`);
  }
}







// --- 主程序 ---

const __dirname = import.meta.dirname;
const filePath = join(__dirname, '..', 'data', 'yst00109.ybn');

// === 步骤 1：IC 计算 ===
// 全局配置：最大分析周期
const MAX_PERIOD = 60;
const candidates = analyzeIC(filePath, MAX_PERIOD);

// 打印频率图（按周期顺序显示）
const sortedByPeriod = [...candidates].sort((a, b) => a[0] - b[0]);
printICGraph(sortedByPeriod);

// === 步骤 2：识别局部峰值 ===
const peaks = findLocalPeaks(sortedByPeriod);
console.log(`\n发现峰值周期: ${peaks.join(', ') || '无'}`);

// === 步骤 3：分析倍数关系，找出基周期 ===
const icMap = new Map(candidates);
const baseCandidates = filterBasePeriods(peaks, icMap);
console.log(`基周期候选: ${baseCandidates.join(', ') || '无'}`);

// === 步骤 4：综合评分和排序 ===
const maxIC = Math.max(...candidates.map(r => r[1]));

// 如果没有找到基周期，使用所有峰值
const finalCandidates = baseCandidates.length > 0 ? baseCandidates : peaks;

if (finalCandidates.length > 0) {
  const scored = finalCandidates.map(period => ({
    period,
    ic: icMap.get(period)!,
    confidence: calculateConfidence(period, icMap.get(period)!, maxIC)
  }));

  // 按置信度降序排序
  scored.sort((a, b) => b.confidence - a.confidence);

  console.log('\n--- 最终候选周期（按置信度排序）---');
  for (const { period, ic, confidence } of scored) {
    console.log(`周期 ${period}: IC=${ic.toFixed(5)}, 置信度=${confidence.toFixed(3)}`);
  }

  console.log(`\n最可能的周期是: ${scored[0].period}`);
} else {
  console.log(`最可能的周期是: 0 或 1`);
}
