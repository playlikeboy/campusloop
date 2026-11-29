/**
 * Pure helpers for the embeddable games catalog (/play/games).
 *
 * Used by `scripts/games/import-games.ts` to turn a raw publisher feed row
 * into a catalog entry, and unit tested in `filter.test.ts`. Nothing here
 * touches the network, the database or the catalog file.
 */

export const GAME_CATEGORIES = [
  { slug: "puzzle", name: "Puzzle" },
  { slug: "casual", name: "Casual" },
  { slug: "arcade", name: "Arcade" },
  { slug: "action", name: "Action" },
  { slug: "adventure", name: "Adventure" },
  { slug: "racing", name: "Racing" },
  { slug: "sports", name: "Sports" },
  { slug: "shooting", name: "Shooting" },
  { slug: "clicker", name: "Clicker" },
  { slug: "dress-up", name: "Dress up" },
  { slug: "multiplayer", name: "Multiplayer" },
] as const;

export type GameCategorySlug = (typeof GAME_CATEGORIES)[number]["slug"];

/** Feed category name (lower case) to our category. Unknown names fall back to the tags. */
const FEED_CATEGORY: Record<string, GameCategorySlug> = {
  puzzle: "puzzle",
  bejeweled: "puzzle",
  hypercasual: "casual",
  cooking: "casual",
  arcade: "arcade",
  action: "action",
  stickman: "action",
  boys: "action",
  adventure: "adventure",
  racing: "racing",
  sports: "sports",
  soccer: "sports",
  shooting: "shooting",
  clicker: "clicker",
  girls: "dress-up",
  multiplayer: "multiplayer",
  ".io": "multiplayer",
  "2 player": "multiplayer",
};

/** Tag to category, used when the feed category is empty or too vague ("3D", "AI"). */
const TAG_CATEGORY: Array<[RegExp, GameCategorySlug]> = [
  [/\b(puzzle|match ?3|logic|brain|sudoku|mahjong|word)\b/, "puzzle"],
  [/\b(racing|race|car|cars|driving|drift|bike|truck|parking)\b/, "racing"],
  [/\b(sports?|football|soccer|basketball|cricket|tennis|golf)\b/, "sports"],
  [/\b(shooting|shooter|shoot|gun)\b/, "shooting"],
  [/\b(clicker|idle|click)\b/, "clicker"],
  [/\b(dress ?up|fashion|makeover|make ?up)\b/, "dress-up"],
  [/\b(multiplayer|2 player|\.io)\b/, "multiplayer"],
  [/\b(adventure|platform|escape)\b/, "adventure"],
  [/\b(action|fight|fighting|battle)\b/, "action"],
  [/\b(casual|hypercasual|relax|relaxation)\b/, "casual"],
];

export function mapCategory(feedCategory: string, tags: string[]): GameCategorySlug {
  const direct = FEED_CATEGORY[feedCategory.trim().toLowerCase()];
  if (direct) return direct;
  const joined = tags.join(" | ").toLowerCase();
  for (const [re, slug] of TAG_CATEGORY) if (re.test(joined)) return slug;
  return "arcade";
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  quot: '"',
  apos: "'",
  nbsp: " ",
  mdash: "-",
  ndash: "-",
  hellip: "...",
  rsquo: "'",
  lsquo: "'",
  rdquo: '"',
  ldquo: '"',
  bull: "-",
  middot: "-",
  times: "x",
  rarr: "to",
  larr: "from",
  raquo: "",
  laquo: "",
  deg: " degrees",
  lt: "",
  gt: "",
};

/**
 * Plain text from a feed field. The feed mixes real entities ("&rsquo;"),
 * entities that lost their "&" and ";" ("mdash", "rsquo"), stray HTML and
 * links. All of it becomes simple ASCII punctuation.
 */
export function cleanFeedText(raw: string | null | undefined): string {
  let text = String(raw ?? "");
  text = text.replace(/<a\b[^>]*>[\s\S]*?<\/a>/gi, " ");
  text = text.replace(/<[^>]+>/g, " ");
  text = text.replace(/https?:\/\/\S+|\bwww\.\S+/gi, " ");
  text = text.replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)));
  text = text.replace(/&([a-z]+);/gi, (m, name: string) => NAMED_ENTITIES[name.toLowerCase()] ?? " ");
  // Entities that lost their "&" and ";" survive as bare lower-case words.
  text = text.replace(/(^|\s)(mdash|ndash|bull|middot|nbsp|hellip)(?=\s|$)/g, "$1-");
  text = text.replace(/(^|\s)amp(?=\s|$)/g, "$1&");
  text = text.replace(/\b([A-Za-z]+)\s?rsquo\s?(s|t|re|ll|ve|d|m)\b/g, "$1'$2");
  text = text.replace(/(^|\s)(rsquo|lsquo|rdquo|ldquo|quot)(?=\s|$)/g, "$1");
  text = text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-");
  // Emoji, pictographs and other symbols: copy on the site stays plain text.
  text = text.replace(/[\u{1F000}-\u{1FAFF}\u{2190}-\u{2BFF}\u{FE00}-\u{FE0F}\u{200B}-\u{200D}\u{E0020}-\u{E007F}]/gu, " ");
  text = text.replace(/(\s-){2,}/g, " -").replace(/\s+/g, " ").trim();
  return text.replace(/^[-\s]+/, "").replace(/\s+([,.!?;:])/g, "$1");
}

/** Cuts at a sentence end when one sits in the last 40% of the room, else at a word. */
export function clampSentence(text: string, max: number): string {
  if (text.length <= max) return text;
  const room = text.slice(0, max);
  const stop = Math.max(room.lastIndexOf(". "), room.lastIndexOf("! "), room.lastIndexOf("? "));
  if (stop > max * 0.6) return room.slice(0, stop + 1);
  const space = room.lastIndexOf(" ");
  return `${room.slice(0, space > max * 0.6 ? space : max - 1).replace(/[\s,;:.\-]+$/, "")}…`;
}

export function gameSlug(title: string): string {
  return title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/['’]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");
}

/** Key used to drop duplicate titles: "Car Parking 3D!" and "car parking 3d" are the same game. */
export function titleKey(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

/** Path segments under /play/games that a game slug must never take. */
export const RESERVED_GAME_SLUGS = new Set(["category", "page", "search", "new", "popular"]);

// Tags that describe the feed or the engine, not the game.
const JUNK_TAG =
  /^(\d+ ?(player|players)?|\d{4} games?|best( games)?|fun|funny|amazing|hot|new|online|free|game|games|html5?( games)?|h5|webgl|unity( ?3d)?( games)?|android|mobile|ios|kids?|boys?|girls?|skills?|levels?|cool|cute|2d|3d( games)?|.*for your (web)?site.*|.*games? for.*|mapi games|mentolatux|puzzleblock|kiz10|y8|poki|crazygames?|friv)$/;

export function cleanTags(raw: string, max = 5): string[] {
  const out: string[] = [];
  for (const part of raw.split(",")) {
    const tag = cleanFeedText(part).toLowerCase();
    if (tag.length < 3 || tag.length > 20) continue;
    if (!/^[a-z0-9 .'-]+$/.test(tag) || JUNK_TAG.test(tag)) continue;
    if (blockReason(tag, "", "")) continue;
    if (!out.includes(tag)) out.push(tag);
    if (out.length === max) break;
  }
  return out;
}

export type BlockReason = "adult" | "gambling" | "violence" | "trademark";

const ADULT =
  /\b(sex|sexy|sexual|nude|naked|strip|stripper|bikini|lingerie|underwear|erotic|hentai|adult|adults|18\+|seduce|seduction|flirt|flirting|kiss|kissing|kisses|dating|boyfriend|girlfriend|lover|lovers|pregnant|pregnancy|twerk|stockings?|hot girls?|drunk\w*|beer|vodka|whisk(e)?y|cigarettes?|smoking|weed|drugs?)\b/i;

const GAMBLING =
  /\b(casino|slots?|slot machine|poker|blackjack|roulette|baccarat|craps|bet|bets|betting|gambl\w*|jackpot|lottery|lotto|bingo|rummy|teen patti|real money|crypto|bitcoin|scratch cards?)\b/i;

const VIOLENCE =
  /\b(gore|gory|blood|bloody|bloodbath|brutal|massacre|torture|slaughter|dismember\w*|murder\w*|kill|kills|killer|killing|assassin\w*|execution\w*|hitman|horror|scary|creepy|nightmare|terror\w*|suicide|corpse|gangsters?|gangsta|mafia|crime|criminals?|stab|stabbing|behead\w*|war crime|zombies?|undead|dead|death\w*|sniper|fps|corona\w*|covid|virus|accident|pimples?)\b/i;

/**
 * Names owned by someone else. A title, tag or description that uses one is
 * almost always a knock-off in an open game feed, so the entry is dropped.
 */
const TRADEMARK = new RegExp(
  `\\b(${[
    // Sandbox and platform games
    "minecraft", "mine ?craft", "herobrine", "creeper", "noob vs pro", "roblox", "robux", "obby", "steal a \\w+",
    "grow a garden", "kogama", "fortnite", "pubg", "free fire", "gta", "grand theft", "call of duty", "counter[- ]?strike",
    "cs ?go", "valorant", "overwatch", "genshin", "mobile legends", "league of legends", "brawl stars", "clash of clans",
    "clash royale", "among us", "impostor", "imposter", "fall guys", "stumble guys", "geometry dash", "subway surf\\w*",
    "temple run", "angry birds?", "candy crush", "flappy", "fruit ninja", "cut the rope", "doodle jump", "crossy road",
    "plants vs\\.? zombies", "pvz", "slither\\.?io", "agar\\.?io", "fireboy", "watergirl", "wordle", "tetris", "bejeweled",
    "zuma", "pac[- ]?man", "bomberman", "candy saga", "hill climb racing", "8 ball pool", "talking tom", "my talking",
    "talking angela", "pou", "toca", "gacha", "tomb raider", "halo", "mortal kombat", "street fighter", "tekken",
    // Console and film characters
    "mario", "luigi", "bowser", "yoshi", "zelda", "kirby", "donkey kong", "sonic", "pokemon", "pok[eé]mon", "pikachu",
    "digimon", "nintendo", "playstation", "xbox", "sega", "disney", "pixar", "frozen", "elsa", "moana", "rapunzel",
    "cinderella", "mickey", "minnie", "barbie", "bratz", "monster high", "lol surprise", "my little pony", "hello kitty",
    "sanrio", "kuromi", "labubu", "lego", "hot wheels", "transformers?", "spider[- ]?man", "batman", "superman", "avengers",
    "marvel", "hulk", "iron ?man", "captain america", "deadpool", "joker", "star wars", "jedi", "harry potter", "hogwarts",
    "jurassic", "shrek", "minions?", "smurfs?", "garfield", "spongebob", "tom and jerry", "tom & jerry", "ben 10",
    "teen titans", "gumball", "peppa", "paw patrol", "bluey", "cocomelon", "masha", "doraemon", "shin ?chan", "naruto",
    "dragon ball", "goku", "one piece", "demon slayer", "jujutsu", "attack on titan", "sailor moon", "hatsune",
    "kpop demon hunters", "squid games?", "wednesday addams",
    // Viral and indie horror IP
    "fnaf", "five nights", "freddy", "skibidi", "sprunki", "incredibox", "brainrot", "tung tung", "sahur", "poppy playtime",
    "huggy wuggy", "rainbow friends", "banban", "siren head", "cartoon cat", "baldi", "bendy", "cuphead",
    "friday night funkin", "fnf", "digital circus", "pomni", "smiling critters", "catnap", "zoonomaly", "alphabet lore",
    "numberblocks", "baby hazel",
    // Board games, brands and people
    "uno", "monopoly", "scrabble", "rubik'?s?", "jenga", "fifa", "nba", "nfl", "uefa", "messi", "ronaldo", "formula 1",
    "ferrari", "lamborghini", "bugatti", "porsche", "bmw", "mercedes", "tesla", "nike", "adidas", "coca[- ]?cola",
    "pepsi", "mcdonald'?s?", "kfc", "starbucks", "tiktok", "instagram", "youtube", "netflix", "mr ?beast", "blackpink",
    "bts", "taylor swift", "poki", "crazygames", "world ?cup\\d*", "champions league", "premier league", "la liga",
    "olympics?", "super bowl", "wimbledon", "nascar", "moto ?gp", "wwe", "ufc", "ipl", "real madrid",
    // More game series and their common knock-off spellings
    "double dragon", "happy wheels", "rider wheels", "fall boys", "fall beans", "ladybug", "miraculous", "contra",
    "metal slug", "streets of rage", "mega ?man", "castlevania", "final fantasy", "need for speed", "asphalt", "forza",
    "gran turismo", "mad max", "john wick", "rambo", "terminator", "godzilla", "king kong", "ninja turtles", "tmnt",
    "power rangers", "scooby", "looney", "simpsons?", "rick and morty", "homescapes", "gardenscapes", "township",
    "farmville", "hay day", "cookie clicker", "papa'?s", "papa louie", "bloons", "kingdom rush", "vampire survivors",
    "stardew", "terraria", "hollow knight", "half[- ]life", "red ball \\d", "vex \\d", "moto x3m", "bob the robber",
    "snail bob", "fancy pants", "wheely", "stick war", "henry stickmin", "duck life", "run \\d", "tunnel rush",
    "drift hunters", "madalin", "shell shockers", "krunker", "1v1\\.?lol", "smash karts", "paper\\.?io", "hole\\.?io",
    "helix jump", "stack ball", "color switch", "piano tiles", "rolling sky", "dancing line", "hill climb",
    "toon blast", "toy blast", "fishdom", "sausage man", "patapim", "tralalero", "bombardiro", "repo", "r\\.e\\.p\\.o",
    "going balls", "kick the \\w+", "war robots", "world of tanks", "world of warships", "angry \\w+", "trump", "biden",
    "obama", "putin", "elon", "musk", "kardashian", "bieber", "santa claus vs",
    "grimace", "noob", "huggy", "kissy", "dalgona", "squid", "adventure time", "among \\w+", "call of \\w+",
    "counter \\w+ strike", "dead island", "dead target", "baby panda", "babybus", "talking \\w+", "arashi", "rurouni",
    "shinobi", "battlegrounds", "mr gun", "love balls", "slither\\w*", "\\w+craft", "craft theft", "theft",
    "456", "stuart", "luca", "finno", "jacky", "mean girls", "stacklands", "sailor", "encanto", "coco", "turning red",
    "inside out", "toy story", "zootopia", "stitch", "simba", "nemo", "wall-?e", "kung fu panda", "madagascar",
    // Vehicle makers
    "jeep", "hummer", "mustang", "audi", "toyota", "prado", "honda", "ford", "nissan", "lambo", "mclaren", "bentley",
    "rolls[- ]royce", "land rover", "range rover", "harley", "ducati", "kawasaki", "yamaha", "suzuki", "jcb", "volvo",
    "scania", "john deere", "boeing", "airbus",
  ].join("|")})\\b`,
  "i"
);

/** Why an entry must be left out of the catalog, or null when it is fine. */
export function blockReason(title: string, tags: string, description: string): BlockReason | null {
  const head = `${title} | ${tags}`;
  const all = `${head} | ${description}`;
  if (ADULT.test(all)) return "adult";
  if (GAMBLING.test(all)) return "gambling";
  if (VIOLENCE.test(all)) return "violence";
  if (TRADEMARK.test(all)) return "trademark";
  return null;
}

/** A title we can show: mostly plain letters and not a keyword list. */
export function isCleanTitle(title: string): boolean {
  if (title.length < 3 || title.length > 40) return false;
  if (!/^[A-Za-z0-9 .:'!&+,\-]+$/.test(title)) return false;
  if (!/[A-Za-z]{3}/.test(title)) return false;
  if (/\b(games?|for (girls|boys|kids)|online|free|unblocked|html5)\b/i.test(title)) return false;
  return title.split(" ").length <= 6;
}

/** "RALLY ART" becomes "Rally Art". Mixed-case titles are left as the developer wrote them. */
export function tidyTitle(title: string): string {
  const letters = title.replace(/[^A-Za-z]/g, "");
  const upper = letters.replace(/[^A-Z]/g, "").length;
  if (letters.length < 5 || upper / letters.length < 0.7) return title;
  return title.replace(/[A-Za-z]+/g, (word) =>
    word.length <= 2 ? word : word[0].toUpperCase() + word.slice(1).toLowerCase()
  );
}

const EMBED_URL = /^https:\/\/html5\.gamemonetize\.co\/([a-z0-9]{16,48})\/$/;
const THUMB_URL = /^https:\/\/img\.gamemonetize\.com\/([a-z0-9]{16,48})\/512x384\.jpg$/;

/**
 * The game key shared by the embed URL and the thumbnail URL, or null when
 * either is missing, not https or not on the feed's own hosts.
 */
export function embedKey(url: string, thumb: string): string | null {
  const key = EMBED_URL.exec(url.trim())?.[1];
  if (!key || THUMB_URL.exec(thumb.trim())?.[1] !== key) return null;
  return key;
}

export const GAME_EMBED_HOST = "html5.gamemonetize.co";
export const GAME_THUMB_HOST = "img.gamemonetize.com";

export function gameEmbedUrl(key: string): string {
  return `https://${GAME_EMBED_HOST}/${key}/`;
}

export function gameThumbUrl(key: string): string {
  return `https://${GAME_THUMB_HOST}/${key}/512x384.jpg`;
}
