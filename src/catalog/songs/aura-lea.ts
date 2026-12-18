import chordpro from './aura-lea.cho?raw';
// C조 4/4, 절 8마디 + 후렴 8마디
const VERSE = 'G4:1 C5:1 B4:1 C5:1 | D5:1 A4:1 D5:2 | C5:1 B4:1 A4:1 B4:1 | C5:4 |';
const CHORUS = 'B4:1 B4:1 B4:2 | C5:1 C5:1 C5:2 | E5:1 D5:1 C5:1 D5:1 | E5:4 | E5:1 E5:1 F5:1 E5:1 | D5:1 A4:1 D5:1 C5:1 | B4:1 B4:1 E5:1 D5:1 | C5:4 |';
export default { chordpro, melody: [VERSE, VERSE, CHORUS].join(' ') };
