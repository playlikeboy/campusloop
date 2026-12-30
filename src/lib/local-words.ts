import { HOME_COUNTRY_CODE, normalizeCountryCode } from "@/lib/country";

/**
 * Campus words that change from country to country. "Hostel", "mess" and
 * "branch" mean little outside South Asia. These are labels only: hashtags and
 * values saved in the database keep their original spelling everywhere.
 */
export interface LocalWords {
  /** Where students live on campus. */
  hostel: string;
  /** Where they eat. */
  mess: string;
  /** What they study. */
  branch: string;
}

const SOUTH_ASIA: LocalWords = { hostel: "hostel", mess: "mess", branch: "branch" };
const NORTH_AMERICA: LocalWords = { hostel: "dorm", mess: "dining hall", branch: "major" };
const UK_AND_OCEANIA: LocalWords = { hostel: "halls", mess: "dining hall", branch: "course" };
const ELSEWHERE: LocalWords = { hostel: "dorm", mess: "canteen", branch: "major" };

const WORDS_BY_COUNTRY: Readonly<Record<string, LocalWords>> = {
  IN: SOUTH_ASIA,
  PK: SOUTH_ASIA,
  BD: SOUTH_ASIA,
  NP: SOUTH_ASIA,
  LK: SOUTH_ASIA,
  US: NORTH_AMERICA,
  CA: NORTH_AMERICA,
  GB: UK_AND_OCEANIA,
  IE: UK_AND_OCEANIA,
  AU: UK_AND_OCEANIA,
  NZ: UK_AND_OCEANIA,
};

/** The words for an ISO alpha-2 country. No country means India's, where most members are. */
export function localWords(countryCode?: string | null): LocalWords {
  return WORDS_BY_COUNTRY[normalizeCountryCode(countryCode) ?? HOME_COUNTRY_CODE] ?? ELSEWHERE;
}

/** "dining hall" -> "Dining hall", for a word that stands alone as a label. */
export function wordLabel(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}
