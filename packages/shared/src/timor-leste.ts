/**
 * Timor-Leste municipalities (ISO 3166-2:TL) — used for shipping zones,
 * saved addresses and the checkout district selector.
 */
export interface Municipality {
  /** ISO 3166-2 subdivision code, e.g. "TL-DI". */
  code: string;
  name: string;
  /** Administrative centre, shown as a hint in the checkout form. */
  capital: string;
}

export const TL_MUNICIPALITIES: readonly Municipality[] = [
  { code: 'TL-DI', name: 'Dili', capital: 'Dili' },
  { code: 'TL-AL', name: 'Aileu', capital: 'Aileu' },
  { code: 'TL-AN', name: 'Ainaro', capital: 'Ainaro' },
  { code: 'TL-BA', name: 'Baucau', capital: 'Baucau' },
  { code: 'TL-BO', name: 'Bobonaro', capital: 'Maliana' },
  { code: 'TL-CO', name: 'Cova Lima', capital: 'Suai' },
  { code: 'TL-ER', name: 'Ermera', capital: 'Gleno' },
  { code: 'TL-LA', name: 'Lautém', capital: 'Lospalos' },
  { code: 'TL-LI', name: 'Liquiçá', capital: 'Liquiçá' },
  { code: 'TL-MF', name: 'Manufahi', capital: 'Same' },
  { code: 'TL-MT', name: 'Manatuto', capital: 'Manatuto' },
  { code: 'TL-OE', name: 'Oecusse (RAEOA)', capital: 'Pante Macassar' },
  { code: 'TL-VI', name: 'Viqueque', capital: 'Viqueque' },
] as const;

export function findMunicipality(code: string): Municipality | undefined {
  return TL_MUNICIPALITIES.find((m) => m.code === code);
}
