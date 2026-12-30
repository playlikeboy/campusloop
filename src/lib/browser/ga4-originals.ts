import { gtagEvent } from "./ga4";

/** Events of CampusLoop Originals. They live beside ga4.ts, which is at its size limit. */

export interface EpisodeRef {
  /** Slug of the show, such as "daksha". */
  show: string;
  number: number;
}

export type EpisodeJoinPlacement = "episode_cover" | "player_end" | "next_episode" | "show_page";

const params = ({ show, number }: EpisodeRef) => ({ show, episode: number, item_id: `${show}-${number}`, content_type: "episode" });

/** Custom: episode_start. The video has really played, not only loaded. `early` = before Instagram. */
export function trackEpisodeStart(episode: EpisodeRef, early: boolean): void {
  gtagEvent("episode_start", { ...params(episode), early });
}

/** Custom: episode_complete. Played to the end. */
export function trackEpisodeComplete(episode: EpisodeRef, early: boolean): void {
  gtagEvent("episode_complete", { ...params(episode), early });
}

/** Custom: episode_join_click. A guest went from an episode to sign-up. */
export function trackEpisodeJoinClick(episode: EpisodeRef, placement: EpisodeJoinPlacement): void {
  gtagEvent("episode_join_click", { ...params(episode), placement });
}
