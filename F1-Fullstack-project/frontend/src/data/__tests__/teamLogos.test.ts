import { describe, expect, it } from 'vitest';
import { getTeamLogo, getTeamLogoToneClass, teamLogos } from '../teamData';

const rawLogoSvgs = import.meta.glob<string>('../../assets/logos/*.svg', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function decodeBase64(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

async function inflateZlib(compressed: Uint8Array<ArrayBuffer>): Promise<number> {
  const source = new ReadableStream<Uint8Array<ArrayBuffer>>({
    start(controller) {
      controller.enqueue(compressed);
      controller.close();
    },
  });
  const decompressed = source.pipeThrough(new DecompressionStream('deflate'));
  const reader = decompressed.getReader();
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value?.byteLength ?? 0;
  }
  return totalBytes;
}

describe('constructor team logos and SVG asset integrity', () => {
  it('resolves logos for all 2026 constructors and sponsor variants', () => {
    const names = [
      'Haas F1 Team',
      'Haas',
      'MoneyGram Haas F1 Team',
      'TGR Haas F1 Team',
      'Haas Ferrari',
      'Cadillac F1 Team',
      'Cadillac',
      'Aston Martin',
      'Aston Martin Aramco',
      'Alpine F1 Team',
      'BWT Alpine',
      'Audi',
      'Ferrari',
      'McLaren',
      'Mercedes',
      'Racing Bulls',
      'VCARB',
      'Red Bull Racing',
      'Oracle Red Bull Racing',
      'Williams',
      'Williams Racing',
      'Kick Sauber',
    ];

    for (const name of names) {
      expect(getTeamLogo(name), `getTeamLogo(${name})`).toBeTruthy();
      expect(teamLogos[name], `teamLogos[${name}]`).toBeTruthy();
    }
  });

  it('applies contrast tone classes only where dark SVGs need brightening', () => {
    expect(getTeamLogoToneClass('Cadillac F1 Team')).toContain('invert');
    expect(getTeamLogoToneClass('Andretti Cadillac')).toContain('invert');
    expect(getTeamLogoToneClass('Aston Martin')).toContain('brightness-125');
    expect(getTeamLogoToneClass('Audi')).toBe('');
    expect(getTeamLogoToneClass('Haas F1 Team')).toBe('');
    expect(getTeamLogoToneClass('Ferrari')).toBe('');
    expect(getTeamLogoToneClass(null)).toBe('');
  });

  it('verifies every SVG logo has a viewBox and valid CRC32/zlib-clean embedded PNGs', async () => {
    const entries = Object.entries(rawLogoSvgs);
    expect(entries.length).toBeGreaterThanOrEqual(12);

    const fileNames = entries.map(([p]) => p.split('/').pop());
    expect(fileNames).toEqual(
      expect.arrayContaining([
        'haas.svg',
        'aston-martin.svg',
        'cadillac.svg',
        'mclaren.svg',
        'williams.svg',
      ]),
    );

    const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

    for (const [filePath, svgText] of entries) {
      expect(svgText, `${filePath} missing <svg`).toContain('<svg');
      expect(svgText, `${filePath} missing </svg>`).toContain('</svg>');
      expect(svgText, `${filePath} missing viewBox`).toContain('viewBox="');

      const uniqueB64 = new Set<string>();
      for (const match of svgText.matchAll(/data:image\/png;base64,([A-Za-z0-9+/=]+)/g)) {
        uniqueB64.add(match[1]);
      }

      for (const b64 of uniqueB64) {
        const bytes = decodeBase64(b64);
        expect(bytes.length, `${filePath} embedded PNG too short`).toBeGreaterThan(24);
        expect(Array.from(bytes.subarray(0, 8)), `${filePath} invalid PNG signature`).toEqual(
          pngSignature,
        );

        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        let pos = 8;
        let hasIend = false;
        const idatParts: Uint8Array[] = [];
        let idatTotalLen = 0;

        while (pos + 8 <= bytes.length) {
          const length = view.getUint32(pos, false);
          const typeBytes = bytes.subarray(pos + 4, pos + 8);
          const type = String.fromCharCode(...typeBytes);
          const dataEnd = pos + 8 + length;
          expect(dataEnd + 4, `${filePath} truncated chunk ${type}`).toBeLessThanOrEqual(bytes.length);

          const chunkAndData = bytes.subarray(pos + 4, dataEnd);
          const storedCrc = view.getUint32(dataEnd, false);
          const computedCrc = crc32(chunkAndData);
          expect(computedCrc, `${filePath} bad CRC32 in chunk ${type}`).toBe(storedCrc);

          if (type === 'IDAT') {
            const part = bytes.subarray(pos + 8, dataEnd);
            idatParts.push(part);
            idatTotalLen += part.length;
          } else if (type === 'IEND') {
            hasIend = true;
          }

          pos = dataEnd + 4;
        }

        expect(pos, `${filePath} trailing bytes after PNG chunks`).toBe(bytes.length);
        expect(hasIend, `${filePath} missing PNG IEND chunk`).toBe(true);
        expect(idatTotalLen, `${filePath} missing PNG IDAT data`).toBeGreaterThan(0);

        const idatCombined = new Uint8Array(new ArrayBuffer(idatTotalLen));
        let offset = 0;
        for (const part of idatParts) {
          idatCombined.set(part, offset);
          offset += part.length;
        }

        const inflatedLen = await inflateZlib(idatCombined);
        expect(inflatedLen, `${filePath} IDAT deflate stream empty`).toBeGreaterThan(0);
      }
    }
  });
});
