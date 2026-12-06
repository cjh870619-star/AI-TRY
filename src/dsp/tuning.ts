export type Tuning = 'standard' | 'lowG';

export interface OpenString {
  number: 1 | 2 | 3 | 4; // ukulele string number (1 = A, nearest the floor)
  name: 'G' | 'C' | 'E' | 'A';
  label: string; // scientific pitch, e.g. 'G4'
  semisFromA4: number;
}

const STANDARD: OpenString[] = [
  { number: 4, name: 'G', label: 'G4', semisFromA4: -2 },
  { number: 3, name: 'C', label: 'C4', semisFromA4: -9 },
  { number: 2, name: 'E', label: 'E4', semisFromA4: -5 },
  { number: 1, name: 'A', label: 'A4', semisFromA4: 0 },
];
const LOW_G: OpenString[] = [{ number: 4, name: 'G', label: 'G3', semisFromA4: -14 }, ...STANDARD.slice(1)];

export function openStrings(t: Tuning): OpenString[] {
  return t === 'lowG' ? LOW_G : STANDARD;
}

export function stringHz(s: OpenString, a4: number): number {
  return a4 * Math.pow(2, s.semisFromA4 / 12);
}

export const centsBetween = (f: number, ref: number) => 1200 * Math.log2(f / ref);
