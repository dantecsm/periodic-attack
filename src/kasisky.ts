import { readFileSync } from 'fs';
import { join } from 'path';

/**
 * 获取一个数的所有因子（不包括1和自身）
 */
function getFactors(num: number): number[] {
  const factors = [];
  for (let i = 2; i <= Math.sqrt(num); i++) {
    if (num % i === 0) {
      factors.push(i);
      if (i !== num / i) factors.push(num / i);
    }
  }
  return factors;
}

/**
 * Kasisky 方法分析异或加密密钥的周期
 * @param input 文件路径或字节数组
 * @param minGramLen 最小分析的 n-gram 长度（默认4）
 * @param maxGramLen 最大分析的 n-gram 长度（默认4）
 * @returns 候选周期及其权重，按权重降序排列
 */
function kasiskyAnalysis(
  input: string | number[],
  minGramLen: number = 4,
  maxGramLen: number = 4
): Array<[number, number]> {
  // 处理输入：支持文件路径或字节数组
  let bytes: number[];
  if (typeof input === 'string') {
    const data = readFileSync(input);
    bytes = Array.from(data);
  } else {
    bytes = input;
  }

  // 限制最大 n-gram 长度不能超过密文长度
  const maxN = Math.min(maxGramLen, bytes.length - 1);
  const minN = minGramLen;
  const periodCounts: Map<number, number> = new Map();

  // 从长到短遍历所有可能的 n-gram 长度
  for (let n = maxN; n >= minN; n--) {
    console.log(`Analyzing ${n}-grams...`);
    const positions: Map<string, number[]> = new Map();

    // 查找所有 n-gram 的位置
    for (let i = 0; i <= bytes.length - n; i++) {
      const gram = bytes.slice(i, i + n).join(',');
      if (!positions.has(gram)) positions.set(gram, []);
      positions.get(gram)!.push(i);
    }

    // 计算重复序列之间的距离
    const distances: number[] = [];
    for (const pos of positions.values()) {
      if (pos.length >= 2) {
        for (let i = 0; i < pos.length - 1; i++) {
          for (let j = i + 1; j < pos.length; j++) {
            distances.push(pos[j] - pos[i]);
          }
        }
      }
    }

    console.log(`Distances count for ${n}-grams: ${distances.length}`);

    if (distances.length > 0) {
      // 统计所有距离的因子频率
      const factorCounts: Map<number, number> = new Map();
      for (const d of distances) {
        const factors = getFactors(d);
        for (const f of factors) {
          factorCounts.set(f, (factorCounts.get(f) || 0) + 1);
        }
      }

      // 将当前 n 的结果合并到总结果中，长 n-gram 有更高权重
      const weight = n;
      for (const [period, count] of factorCounts) {
        periodCounts.set(period, (periodCounts.get(period) || 0) + count * weight);
      }
    }
  }

  if (periodCounts.size === 0) {
    console.log('No repeating sequences found.');
    return [[1, 0]];
  }

  // 按权重降序排序，返回前5个候选周期
  const sortedPeriods = Array.from(periodCounts.entries()).sort((a, b) => b[1] - a[1]);
  return sortedPeriods.slice(0, 5);
}

const __dirname = import.meta.dirname;
const filePath = join(__dirname, '..', 'data', 'yst00123.ybn');
const candidates = kasiskyAnalysis(filePath, 3, 8);
console.log('候选 periods:');
for (const [p, c] of candidates) {
  console.log(`周期 ${p}: 权重 ${c}`);
}

console.log('最可能的周期是:', candidates[0][0]);