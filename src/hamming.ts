import { readFileSync } from 'fs';
import { join } from 'path';

// 全局配置：最大分析周期
const MAX_PERIOD = 32;

/**
 * 计算两个字节之间的汉明距离（不同位的个数）
 */
function hammingDistanceByte(a: number, b: number): number {
  let xor = a ^ b;
  let distance = 0;
  while (xor > 0) {
    distance += xor & 1;
    xor >>= 1;
  }
  return distance;
}

/**
 * 计算两个字节数组之间的归一化汉明距离
 * @param bytes1 第一个字节数组
 * @param bytes2 第二个字节数组
 * @returns 归一化汉明距离（每字节的平均汉明距离），如果数据不足返回 Infinity
 */
function normalizedHammingDistance(bytes1: number[], bytes2: number[]): number {
  const len = Math.min(bytes1.length, bytes2.length);
  
  // 放松限制：至少需要 2 个字节才能计算
  if (len < 2) {
    return Infinity;
  }
  
  let totalDistance = 0;
  
  for (let i = 0; i < len; i++) {
    totalDistance += hammingDistanceByte(bytes1[i], bytes2[i]);
  }
  
  return totalDistance / len;
}

/**
 * 使用汉明距离方法分析密钥周期
 * @param input 文件路径或字节数组
 * @param maxPeriod 尝试分析的最大周期长度
 * @returns 分析结果列表，包含周期长度和对应的归一化汉明距离
 */
function analyzeHamming(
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

  console.log(`⚠️  注意：汉明距离法只用于异或加密，数学基础是 H(y1^y2) = H(x1^x2)，且 x1 x2 处于符合明文语言的分布中，往往只有异或才满足 y1^y2 = x1^x2`);
  console.log(`正在分析周期 1 到 ${maxPeriod}...`);
  console.log(`文件大小: ${bytes.length} 字节`);

  // 检查文件大小是否足够进行分析
  // 放松限制：最少需要 (maxPeriod + 10) 字节即可进行分析
  const minRequiredSize = maxPeriod + 10;
  if (bytes.length < minRequiredSize) {
    console.warn(`⚠️  警告: 文件较小 (${bytes.length} 字节)，建议至少 ${minRequiredSize} 字节以获得更准确的结果`);
  }

  // 动态调整比较长度，确保有足够的数据进行比较
  // 对于每个 period，我们使用 (bytes.length - period) / 2 的长度
  // 这样可以确保即使对于大的 period 也有足够的数据
  for (let period = 1; period <= maxPeriod; period++) {
    // 计算可用的比较长度
    const compareLen = Math.floor((bytes.length - period) / 2);
    
    // 放松限制：至少需要 2 个字节才能计算
    if (compareLen < 2) {
      results.push([period, Infinity]);
      continue;
    }
    
    // 取前半部分和后半部分进行比较
    // 
    // 示例（假设 period = 4）:
    // 密文: [A, B, C, D, E, F, G, H, I, J, K, L, ...]
    // 位置:  0  1  2  3  4  5  6  7  8  9  10 11
    // 
    // firstHalf:  [A, B, C, D, E, F, ...]  (从位置 0 开始，长度 compareLen)
    // secondHalf: [E, F, G, H, I, J, ...]  (从位置 period 开始，长度 compareLen)
    // 
    // 比较: A vs E, B vs F, C vs G, D vs H, ...
    const firstHalf = bytes.slice(0, compareLen);
    const secondHalf = bytes.slice(period, period + compareLen);
    
    // 计算归一化汉明距离
    const distance = normalizedHammingDistance(firstHalf, secondHalf);
    results.push([period, distance]);
  }

  return results;
}

/**
 * 找局部极小值（汉明距离的局部最小值）
 * 注意：汉明距离越低，越可能是真实周期
 */
function findLocalMinima(results: Array<[number, number]>): number[] {
  const minima: number[] = [];
  
  for (let i = 1; i < results.length - 1; i++) {
    const current = results[i][1];
    const prev = results[i - 1][1];
    const next = results[i + 1][1];
    
    // 当前点比前后都低，且汉明距离显著低于随机水平
    // 随机数据的期望汉明距离约为 4（每字节 8 位，一半不同）
    // 真实密钥周期应该显著低于这个值
    if (current < prev && current < next && current < 3.8) {
      minima.push(results[i][0]);
    }
  }
  
  return minima;
}

/**
 * 倍数分析：过滤掉倍数周期
 */
function filterBasePeriods(minima: number[], results: Map<number, number>): number[] {
  const baseCandidates: number[] = [];
  
  for (const period of minima) {
    // 检查是否有更小的周期（在 minima 中）能整除当前周期
    const hasDivisor = minima.some(p => 
      p < period && period % p === 0 && results.get(p)! < 3.8
    );
    
    if (!hasDivisor) {
      baseCandidates.push(period);
    }
  }
  
  return baseCandidates;
}

/**
 * 计算置信度
 * 注意：汉明距离越低，置信度越高
 */
function calculateConfidence(period: number, distance: number, minDistance: number): number {
  // 归一化距离（距离越小越好）
  // 使用倒数，使得距离越小，归一化值越大
  const normalizedDist = minDistance / (distance + 0.001);
  
  // 周期越小越可能 (0-1)
  const sizeFactor = Math.min(MAX_PERIOD / period, 1);
  
  // 综合置信度：距离占 70%，周期大小占 30%
  return normalizedDist * 0.7 + sizeFactor * 0.3;
}

/**
 * 生成汉明距离趋势图（ASCII 折线图）
 * 注意：汉明距离越低，越可能是真实周期
 */
function printHammingGraph(results: Array<[number, number]>) {
  // 过滤掉 Infinity 值
  const validResults = results.filter(r => r[1] !== Infinity);
  
  if (validResults.length === 0) {
    console.log('\n--- 汉明距离趋势图 ---');
    console.log('数据不足，无法绘制图表');
    return;
  }
  
  const minDistance = Math.min(...validResults.map(r => r[1]));
  const maxDistance = Math.max(...validResults.map(r => r[1]));
  const range = maxDistance - minDistance || 1;
  
  console.log('\n--- 汉明距离趋势图（距离越低越好）---');
  console.log('周期  距离   趋势');
  console.log('----  ------  ' + '-'.repeat(50));
  
  for (const [period, distance] of results) {
    if (distance === Infinity) {
      console.log(`${period.toString().padStart(2)}:  N/A    (数据不足)`);
      continue;
    }
    
    // 计算归一化位置（0-50）
    const normalized = ((distance - minDistance) / range);
    const position = Math.round(normalized * 50);
    
    // 绘制趋势线
    // 使用不同字符表示不同高度
    let marker = '·';
    if (distance < minDistance + range * 0.2) {
      marker = '█';  // 低距离（好）
    } else if (distance < minDistance + range * 0.5) {
      marker = '▓';  // 中低距离
    } else if (distance < minDistance + range * 0.8) {
      marker = '▒';  // 中高距离
    } else {
      marker = '░';  // 高距离（差）
    }
    
    const bar = ' '.repeat(position) + marker;
    const valueStr = distance.toFixed(3);
    
    console.log(`${period.toString().padStart(2)}:  ${valueStr}  ${bar}`);
  }
  
  console.log('\n图例: █ 极低(好)  ▓ 中低  ▒ 中高  ░ 高(差)  · 基准');
}

// --- 主程序 ---

const __dirname = import.meta.dirname;
const filePath = join(__dirname, '..', 'data', 'yst00123.ybn');

// === 步骤 1：汉明距离计算 ===
const candidates = analyzeHamming(filePath, MAX_PERIOD);

// 打印频率图（按周期顺序显示）
const sortedByPeriod = [...candidates].sort((a, b) => a[0] - b[0]);
printHammingGraph(sortedByPeriod);

// === 步骤 2：识别局部极小值 ===
const minima = findLocalMinima(sortedByPeriod);
console.log(`\n发现极小值周期: ${minima.join(', ') || '无'}`);

// === 步骤 3：分析倍数关系，找出基周期 ===
const distMap = new Map(candidates);
const baseCandidates = filterBasePeriods(minima, distMap);
console.log(`基周期候选: ${baseCandidates.join(', ') || '无'}`);

// === 步骤 4：综合评分和排序 ===
const minDistance = Math.min(...candidates.map(r => r[1]));

// 如果没有找到基周期，使用所有极小值
const finalCandidates = baseCandidates.length > 0 ? baseCandidates : minima;

if (finalCandidates.length > 0) {
  const scored = finalCandidates.map(period => ({
    period,
    distance: distMap.get(period)!,
    confidence: calculateConfidence(period, distMap.get(period)!, minDistance)
  }));

  // 按置信度降序排序
  scored.sort((a, b) => b.confidence - a.confidence);

  console.log('\n--- 最终候选周期（按置信度排序）---');
  for (const { period, distance, confidence } of scored) {
    console.log(`周期 ${period}: 汉明距离=${distance.toFixed(5)}, 置信度=${confidence.toFixed(3)}`);
  }

  console.log(`\n最可能的周期是: ${scored[0].period}`);
} else {
  console.log(`\n最可能的周期是: 0 或 1`);
}
