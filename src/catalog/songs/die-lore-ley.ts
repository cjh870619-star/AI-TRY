import chordpro from './die-lore-ley.cho?raw';
// C조 6/8(박 = 8분음표), 여린내기 1마디 + 16마디(A A B A')
const A_HEAD = 'G4:1.5 A4:0.5 G4:1 C5:1 B4:1 A4:1 | G4:3 F4:2 F4:1 |';
export default {
  chordpro,
  melody: [
    'r:5 G4:1 |',
    A_HEAD, 'E4:2 E4:1 D4:1 C4:1 D4:1 | E4:5 D4:1 |',
    A_HEAD, 'E4:2 E4:1 G4:1 F4:1 D4:1 | C4:5 E4:1 |',
    'D4:1.5 E4:0.5 D4:1 G4:1 D4:1 D4:1 | B4:3 A4:2 A4:1 | G4:2 G4:1 F#4:1 G4:1 A4:1 | G4:5 G4:1 |',
    'G4:1.5 A4:0.5 G4:1 C5:1 B4:1 A4:1 | G4:2 E5:1 D5:2 D5:1 | C5:2 C5:1 B4:1 A4:1 B4:1 | C5:6 |',
  ].join(' '),
};
