import chordpro from './santa-lucia.cho?raw';
// C조 3/4, 8마디 + 8마디 + 뒤 8마디 되풀이(끝 두 마디만 다름)
const A = 'G4:1 G4:1.5 C5:0.5 | C5:0.5 B4:0.5 B4:2 | G4:1 G4:1.5 A4:0.5 | A4:1 G4:2 | E4:1 A4:1 G4:1 | G4:0.5 F#4:0.5 F4:2 | F4:1 E4:1 D4:0.5 D4:0.5 | A4:1 G4:2 |';
const B_HEAD = 'E5:1 D5:1 C5:0.5 C5:0.5 | B4:0.5 A4:0.5 D5:2 | D5:1 C5:1 A4:1 | F#4:0.5 G4:0.5 C5:2 | E5:0.5 C5:0.5 C5:0.5 G4:0.5 G4:0.5 E4:0.5 | F4:0.5 D5:0.5 D5:2 |';
const END1 = 'D5:1 A4:1.5 B4:0.5 | D5:1 C5:2 |';
const END2 = 'D5:1 E5:1.5 D5:0.5 | D5:1 C5:2 |';
export default { chordpro, melody: [A, B_HEAD, END1, B_HEAD, END2].join(' ') };
