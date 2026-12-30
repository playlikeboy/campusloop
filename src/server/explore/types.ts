/** Response of GET /api/explore/home. Shared by the route and the Explore client. */

export type ExploreScope = "CAMPUS" | "INDIA";

export interface ExplorePost {
  id: string;
  snippet: string;
  type: string;
  createdAt: string;
  votes: number;
  comments: number;
  /** Display name, or "Anonymous" when the post hides its author. */
  authorLabel: string;
  author: { username: string; avatarUrl: string | null } | null;
  collegeName: string | null;
}

export interface ExploreConfession {
  id: string;
  snippet: string;
  createdAt: string;
  votes: number;
  comments: number;
}

export interface ExploreEvent {
  id: string;
  slug: string;
  title: string;
  clubName: string;
  mode: string;
  venue: string | null;
  startDate: string;
  endDate: string;
  /** When the list was made, so the server and the browser agree on what has started. */
  listedAt: string;
  bannerUrl: string | null;
  entryFee: string | null;
  atYourCollege: boolean;
}

export interface ExploreCommunity {
  id: string;
  slug: string | null;
  name: string;
  avatarUrl: string | null;
  category: string;
  members: number;
  postsThisWeek: number;
}

export interface ExploreStudyItem {
  id: string;
  title: string;
  subjectCode: string;
  subjectName: string;
  branch: string;
  semester: number;
  resourceType: string;
  createdAt: string;
}

export interface ExploreCollege {
  id: string;
  slug: string;
  name: string;
  logoUrl: string | null;
  postsThisWeek: number;
}

export interface ExploreGame {
  slug: string;
  title: string;
  thumb: string;
  categoryName: string;
}

export interface ExploreHome {
  scope: ExploreScope;
  viewer: {
    signedIn: boolean;
    collegeName: string | null;
    collegeShortName: string | null;
    branch: string | null;
  };
  week: {
    /** Real posts in scope over the last 7 days. */
    posts: number;
    /** Verified students at the viewer's college (campus scope) or students who joined this week (India). */
    students: number;
    onlineNow: number | null;
    upcomingEvents: number;
  };
  tags: Array<{ tag: string; count: number }>;
  hotPosts: ExplorePost[];
  /** Where the confessions come from: the campus only once it has enough students. */
  confessionsScope: ExploreScope;
  confessions: ExploreConfession[];
  events: ExploreEvent[];
  communities: ExploreCommunity[];
  study: ExploreStudyItem[];
  colleges: ExploreCollege[];
  games: ExploreGame[];
}
