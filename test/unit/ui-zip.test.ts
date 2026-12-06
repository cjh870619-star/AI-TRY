// 검증 기록 묶음 ZIP: 우리 읽기 함수와 파이썬 zipfile(표준 구현)로 모두 열리는지
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { zipStore, unzipStore, crc32 } from '../../src/practice/zip.ts';

describe('zipStore', () => {
  it('round-trips and is readable by a standard unzip', () => {
    const files = [{ name: 'a.json', data: new TextEncoder().encode('{"가":1}') }, { name: 'b.wav', data: new Uint8Array([0, 1, 2, 255]) }];
    const z = zipStore(files, new Date(2026, 11, 6, 9, 0, 0));
    expect(unzipStore(z).map((f) => [f.name, Array.from(f.data)])).toEqual(files.map((f) => [f.name, Array.from(f.data)]));
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    const dir = mkdtempSync(join(tmpdir(), 'zip-'));
    writeFileSync(join(dir, 't.zip'), z);
    const py = execFileSync('python3', ['-I', '-c', 'import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);print(z.testzip());print(",".join(z.namelist()));print(z.read("a.json").decode())', join(dir, 't.zip')]).toString();
    expect(py.trim().split('\n')).toEqual(['None', 'a.json,b.wav', '{"가":1}']);
  });
});
