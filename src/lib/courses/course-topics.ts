/**
 * Which study material belongs next to a course. Matched on the title only: the
 * tags of imported courses are too broad for this. Every AI course is tagged
 * "machine-learning", CS50x is tagged "sql", and 177 courses are tagged only
 * "computer-science". No subject in the title means no section.
 */

export interface CourseTopic {
  /** Subject name shown to the reader and used as the search text. */
  name: string;
  /** Names the subject in a course title. */
  course: RegExp;
  /** Postgres regex for `academic_resources.subject_name`, matched from the start of a word. */
  subject: string;
}

/** First match wins, so the narrower subject comes first. */
export const COURSE_TOPICS: CourseTopic[] = [
  { name: "Data Structures", course: /\b(data structures?|dsa|binary (search )?trees?|linked lists?)\b/i, subject: "data structures?" },
  { name: "Distributed Systems", course: /\bdistributed systems?\b/i, subject: "distributed systems?" },
  { name: "Cryptography and Network Security", course: /\b(cryptography|network security|cyber ?security)\b/i, subject: "(cryptography|network security|cyber security)" },
  { name: "Computer Networks", course: /\bcomputer networks?\b/i, subject: "computer network(s|ing)?" },
  { name: "Operating Systems", course: /(?<!real[- ]time )\boperating systems?\b/i, subject: "operating systems?" },
  { name: "Database Management Systems", course: /\b(dbms|database|sql|mysql)\b/i, subject: "(database management|database systems?|dbms)" },
  { name: "Computer Organization and Architecture", course: /\bcomputer (organi[sz]ation|architecture)\b/i, subject: "computer (organi[sz]ation|architecture)" },
  { name: "Theory of Computation", course: /\b(theory of computation|toc|automata)\b/i, subject: "(theory of computation|automata)" },
  { name: "Compiler Design", course: /\bcompilers?\b/i, subject: "compiler" },
  { name: "Software Engineering", course: /\bsoftware engineering\b/i, subject: "software engineering" },
  { name: "Discrete Mathematics", course: /\b(discrete (math|mathematics|structures?)|mathematics for computer science)\b/i, subject: "discrete (math|structure)" },
  {
    name: "Design and Analysis of Algorithms",
    course: /(^[\d. ]*algorithms?( \(|$)|\b(analysis of algorithms?|daa|introduction to algorithms|computer algorithms|greedy algorithms?|sorting algorithms?|dynamic programming)\b)/i,
    subject: "(design (and|&) analysis of algorithms?|analysis (and|&) design of algorithms?|daa$)",
  },
  { name: "Mathematics for Data Science", course: /\bmath(s|ematics) for data science\b/i, subject: "mathematics for data science" },
  { name: "Probability and Statistics", course: /\b(probability|statistics)\b/i, subject: "(probability|statistics)" },
  { name: "Natural Language Processing", course: /\b(natural language processing|nlp)\b/i, subject: "natural language processing" },
  { name: "Computer Vision", course: /\b(computer vision|image processing)\b/i, subject: "(computer vision|image processing)" },
  { name: "Deep Learning", course: /\b(deep learning|neural networks?)\b/i, subject: "(deep learning|neural networks?)" },
  { name: "Machine Learning", course: /\bmachine learning\b/i, subject: "machine learning" },
  {
    name: "Artificial Intelligence",
    course: /\bartificial intelligence\b/i,
    subject: "artificial intelligence( principles.*| (and|&) expert systems?)?$",
  },
  { name: "Data Science", course: /\bdata science\b/i, subject: "(data science|python for data ?science)" },
  { name: "Cloud Computing", course: /\bcloud computing\b/i, subject: "cloud computing" },
  { name: "Soft Computing", course: /\bsoft computing\b/i, subject: "soft computing" },
  { name: "Data Communication", course: /\bdata communication\b/i, subject: "data communication" },
  { name: "Digital Electronics", course: /\bdigital (electronics|logic)\b/i, subject: "digital (electronics|logic)" },
  { name: "Analog Electronics", course: /\banalog (electronics|circuits?)\b/i, subject: "analog (electronics|circuits?)" },
  { name: "Signals and Systems", course: /\bsignals? (and|&) systems?\b/i, subject: "signals? (and|&) systems?" },
  { name: "Digital Signal Processing", course: /\bdigital signal processing\b/i, subject: "digital signal processing" },
  { name: "Digital Communication", course: /\bdigital communication\b/i, subject: "digital communication" },
  { name: "Microprocessors", course: /\bmicro(processors?|controllers?)\b/i, subject: "microprocessors?" },
  { name: "Electronic Devices", course: /\bsemiconductor devices?\b/i, subject: "(semiconductor|electronic) devices" },
  { name: "Control Systems", course: /\bcontrol systems?\b/i, subject: "control systems?" },
  { name: "Network Theory", course: /\bnetwork theory\b/i, subject: "network theory" },
  { name: "Thermodynamics", course: /\bthermodynamics\b/i, subject: "thermodynamics" },
  { name: "Fluid Mechanics", course: /\bfluid mechanics\b/i, subject: "fluid mechanics" },
  { name: "Strength of Materials", course: /\b(strength|mechanics) of materials\b/i, subject: "(strength of materials?|mechanics of (solids|materials))" },
  { name: "Linear Algebra", course: /\blinear algebra\b/i, subject: "linear algebra" },
  { name: "Differential Equations", course: /\bdifferential equations?\b/i, subject: "((ordinary|partial) )?differential equations?" },
  { name: "Calculus", course: /\bcalculus\b/i, subject: "calculus" },
  { name: "Engineering Mathematics", course: /\bengineering mathematics\b/i, subject: "(engineering mathematics|mathematics ?-? ?(i|ii|iii|1|2|3)$)" },
  { name: "Engineering Physics", course: /\bengineering physics\b/i, subject: "(engineering physics|physics$)" },
  { name: "Organic Chemistry", course: /\borganic chemistry\b/i, subject: "organic chemistry" },
  { name: "Pharmacology", course: /\bpharmacology\b/i, subject: "pharmacology" },
  { name: "Anatomy and Physiology", course: /\b(anatomy|physiology)\b/i, subject: "human anatomy" },
  { name: "Microeconomics", course: /\bmicroeconomics\b/i, subject: "microeconomics" },
  { name: "Macroeconomics", course: /\bmacroeconomics\b/i, subject: "macroeconomics" },
  { name: "Accounting", course: /\baccount(ing|ancy)\b/i, subject: "account(ing|ancy)" },
  { name: "Psychology", course: /\bpsychology\b/i, subject: "psychology" },
  { name: "Object Oriented Programming", course: /\b(oops?|object[- ]oriented)\b/i, subject: "object[- ]oriented prog" },
  { name: "Java", course: /\bjava\b/i, subject: "java\\M" },
  { name: "Python", course: /\bpython\b/i, subject: "python" },
  { name: "C++", course: /\bc\+\+/i, subject: "c\\+\\+" },
  { name: "C Programming", course: /(^|[\s(])c (programming|language)\b/i, subject: "(programming for problem solving|programming concepts with c$)" },
];

export function courseTopic(title: string): CourseTopic | null {
  return COURSE_TOPICS.find((t) => t.course.test(title)) ?? null;
}
