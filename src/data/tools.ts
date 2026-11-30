/** Плитки розділу «Інструменти»: назва, колір фону, вміст SVG (viewBox 0 0 100 100). */
export interface Tool {
  name: string;
  bg: string;
  svg: string;
}

const salt = Array.from(
  { length: 14 },
  (_, i) =>
    `<rect x="${22 + ((i * 37) % 56)}" y="${26 + ((i * 23) % 48)}" width="6" height="6" transform="rotate(${i * 25} ${25 + ((i * 37) % 56)} ${29 + ((i * 23) % 48)})"/>`,
).join('');

export const tools: Tool[] = [
  { name: 'залізо', bg: '#3d4a6b', svg: '<path d="M20 80 L70 30 M62 22 l16 16 M30 70 l-8 8" stroke="#dfe6ff" stroke-width="6" stroke-linecap="round"/>' },
  { name: 'дерево', bg: '#6b3f1d', svg: '<circle cx="50" cy="50" r="34" fill="none" stroke="#f0c48a" stroke-width="3"/><circle cx="50" cy="50" r="22" fill="none" stroke="#f0c48a" stroke-width="3"/><circle cx="50" cy="50" r="9" fill="#f0c48a"/>' },
  { name: 'трави', bg: '#3c5a24', svg: '<path d="M50 90 V20 M50 40 C35 35 30 25 28 15 M50 55 C65 50 72 40 74 28 M50 70 C38 66 32 58 28 50" fill="none" stroke="#c8e29a" stroke-width="4" stroke-linecap="round"/>' },
  { name: 'вогонь', bg: '#8c2a0a', svg: '<path d="M50 88 C25 80 28 52 46 34 C46 50 58 50 56 22 C80 40 82 80 50 88 Z" fill="#ffb347"/><path d="M50 86 C40 80 42 66 50 58 C58 68 60 80 50 86Z" fill="#fff3c4"/>' },
  { name: 'звук', bg: '#28306e', svg: '<path d="M10 50 H22 L28 30 L36 72 L44 20 L52 80 L60 36 L68 62 L74 44 L80 50 H92" fill="none" stroke="#b5c2ff" stroke-width="4" stroke-linejoin="round"/>' },
  { name: 'образи', bg: '#6e1d4a', svg: '<rect x="24" y="18" width="40" height="58" rx="4" fill="#f4d9e6" transform="rotate(-10 44 47)"/><rect x="38" y="24" width="40" height="58" rx="4" fill="#ff8fb8" transform="rotate(8 58 53)"/>' },
  { name: 'камінь', bg: '#4a4a4a', svg: '<path d="M18 70 C16 48 32 30 54 32 C76 34 86 52 82 70 C70 82 30 84 18 70Z" fill="#b9b2a6"/>' },
  { name: 'свічка', bg: '#3b2a12', svg: '<rect x="40" y="44" width="20" height="44" rx="2" fill="#f2e6c8"/><path d="M50 16 C42 28 44 38 50 40 C56 38 58 28 50 16Z" fill="#ffcf5c"/>' },
  { name: 'нитка', bg: '#7a1f1f', svg: '<path d="M14 60 C30 20 46 90 60 40 S86 50 88 30" fill="none" stroke="#ff5a5a" stroke-width="4"/><circle cx="14" cy="60" r="5" fill="#ff5a5a"/>' },
  { name: 'вода', bg: '#0f4a66', svg: '<path d="M50 14 C36 40 26 52 26 64 A24 24 0 0 0 74 64 C74 52 64 40 50 14Z" fill="#8fd8ff"/>' },
  { name: 'сіль', bg: '#5b5f6e', svg: `<g fill="#fff">${salt}</g>` },
  { name: 'ключ', bg: '#5a4a12', svg: '<circle cx="34" cy="50" r="14" fill="none" stroke="#ffd96b" stroke-width="6"/><path d="M48 50 H86 M74 50 V62 M84 50 V60" stroke="#ffd96b" stroke-width="6"/>' },
];
