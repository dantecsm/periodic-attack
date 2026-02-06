import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface FrequencyResult {
  byte: number;
  hex: string;
  xorValue: string;
  count: number;
  ratio: string;
}

function analyzeFileFrequency(filePath: string, splitCount: number, xorKey: number): void {
  // Read the input file
  const data = fs.readFileSync(filePath);

  // Split the file into splitCount sub-files based on index mod splitCount
  const subFiles: Buffer[] = [];
  for (let i = 0; i < splitCount; i++) {
    subFiles.push(Buffer.alloc(0));
  }

  for (let i = 0; i < data.length; i++) {
    const remainder = i % splitCount;
    subFiles[remainder] = Buffer.concat([subFiles[remainder], Buffer.from([data[i]])]);
  }

  // Analyze byte frequency for each sub-file (in memory only)
  console.log('\n========== Byte Frequency Analysis ==========\n');

  for (let i = 0; i < splitCount; i++) {
    const buffer = subFiles[i];
    
    // Calculate frequency
    const frequency: { [key: number]: number } = {};
    
    for (let j = 0; j < buffer.length; j++) {
      const byte = buffer[j];
      frequency[byte] = (frequency[byte] || 0) + 1;
    }
    
    // Sort by frequency (descending) and get top 5
    const sorted = Object.entries(frequency)
      .map(([byte, count]) => {
        const byteVal = parseInt(byte, 10);
        return {
          byte: byteVal,
          hex: '0x' + byteVal.toString(16).padStart(2, '0').toUpperCase(),
          xorValue: '0x' + (byteVal ^ xorKey).toString(16).padStart(2, '0').toUpperCase(),
          count: count,
          ratio: (count / buffer.length * 100).toFixed(2)
        };
      })
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
    
    const xorHex = '0x' + xorKey.toString(16).padStart(2, '0').toUpperCase();
    console.log(`Split ${i} (${buffer.length} bytes)`);
    console.log(`Rank | Byte  | Xor ${xorHex} | Frequency | Ratio`);
    console.log('-----|-------|------------|-----------|-------');
    
    sorted.forEach((item, idx) => {
      console.log(
        `${(idx + 1).toString().padEnd(4)} | ${item.hex.padEnd(5)} | ${item.xorValue.padEnd(10)} | ${item.count.toString().padEnd(9)} | ${item.ratio}%`
      );
    });
    
    console.log('');
  }
}

// Example usage
const dataDir = path.join(__dirname, '..', 'data');
const inputFile = path.join(dataDir, 'yst00123.ybn');
analyzeFileFrequency(inputFile, 4, 0x00);
