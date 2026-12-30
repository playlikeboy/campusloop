/** One college in a list, as the directory API returns it. */
export interface CollegeItem {
  id: string;
  slug?: string | null;
  name: string;
  state: string | null;
  district: string | null;
  website: string | null;
  yearOfEstablishment: number | null;
  aisheCode: string;
  logoUrl?: string | null;
  bannerUrl?: string | null;
  nirfRank?: number | null;
  description?: string | null;
  websiteDomain?: string | null;
  postCount?: number;
  country?: string | null;
  /** ISO alpha-2; a country badge shows for colleges outside India. */
  countryCode?: string | null;
  /** True only when the college has a verified student email domain. Rows show the mint sticker for it. */
  verified?: boolean;
}
