/**
 * Розділи сторінки в порядку показу.
 * `bg` — колір фону сторінки, коли розділ у центрі екрана.
 * `stars` — кількість «променів» у зірці розділу на мапі.
 * `key` — вагомий розділ: на мапі його зірка більша, яскравіша, з довшими й товщими променями.
 * Порядок тут = порядок на мапі, у бічній навігації та в LAYOUT (src/scripts/cosmos.js).
 */
export interface SectionMeta {
  id: string;
  label: string;
  bg: string;
  stars: number;
  key?: boolean;
}

export const SECTIONS = [
  { id: 'sens', label: 'Сенс', bg: '#0b1fb0', stars: 14, key: true },
  { id: 'dlia-koho', label: 'Для кого', bg: '#6c05a8', stars: 12 },
  { id: 'mekhanika', label: 'Механіка', bg: '#07402c', stars: 18, key: true },
  { id: 'instrumenty', label: 'Інструменти', bg: '#7a2a10', stars: 16 },
  { id: 'podii', label: 'Події', bg: '#0c5560', stars: 20, key: true },
  { id: 'istorii', label: 'Історії', bg: '#650d2c', stars: 11 },
  { id: 'atmosfera', label: 'Атмосфера', bg: '#1c120d', stars: 15 },
  { id: 'avtory', label: 'Автори', bg: '#0b1fb0', stars: 10 },
  { id: 'formaty', label: 'Формати', bg: '#5a079e', stars: 9 },
  { id: 'faq', label: 'Питання', bg: '#07402c', stars: 13 },
  { id: 'etyka', label: 'Етика', bg: '#14161f', stars: 8 },
  { id: 'vkhid', label: 'Вхід', bg: '#0b1fb0', stars: 7, key: true },
] as const satisfies readonly SectionMeta[];

export type SectionId = (typeof SECTIONS)[number]['id'];

export const section = (id: SectionId): SectionMeta => {
  const s = SECTIONS.find((x) => x.id === id);
  if (!s) throw new Error(`Unknown section: ${id}`);
  return s;
};
