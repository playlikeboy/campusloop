/**
 * Hand-written cold-start content for scripts/db/seed-activity.ts.
 *
 * Every post here is written as a seeded persona (user_profiles.is_seeded = true)
 * and is inserted with posts.is_seeded = true. Nothing here names a real person,
 * a real college or a real member, and there are no links, phone numbers or emails.
 *
 * Format: N / Q / M / P helpers. A comment is a string, or an array where the
 * first item is the comment and the rest are replies to it.
 *
 * Languages: en (English), hg (Hinglish), hi (Hindi, Devanagari),
 * ta / te / bn / mr (Tamil, Telugu, Bengali, Marathi in Latin script).
 */

export type SeedLang = "en" | "hg" | "hi" | "ta" | "te" | "bn" | "mr";
export type SeedPostType = "NORMAL" | "QUESTION" | "POLL" | "MEME";
/** A comment, or [comment, reply, reply]. */
export type SeedComment = string | [string, ...string[]];

export interface SeedPost {
  type: SeedPostType;
  lang: SeedLang;
  body: string;
  options?: string[];
  comments: SeedComment[];
}

const N = (lang: SeedLang, body: string, ...comments: SeedComment[]): SeedPost => ({
  type: "NORMAL",
  lang,
  body,
  comments,
});
const Q = (lang: SeedLang, body: string, ...comments: SeedComment[]): SeedPost => ({
  type: "QUESTION",
  lang,
  body,
  comments,
});
const M = (lang: SeedLang, body: string, ...comments: SeedComment[]): SeedPost => ({
  type: "MEME",
  lang,
  body,
  comments,
});
const P = (lang: SeedLang, body: string, options: string[], ...comments: SeedComment[]): SeedPost => ({
  type: "POLL",
  lang,
  body,
  options,
  comments,
});

export const SEED_POSTS: SeedPost[] = [
  // ───────────────────────── English ─────────────────────────
  N(
    "en",
    "mess served the same aloo sabzi for the fourth day in a row. at this point the potato and i are in a committed relationship",
    "at least yours has aloo in it. ours is just yellow water",
    ["day 4 is rookie numbers", "this is the way", "we stopped counting in september"],
    "the sabzi changes names, never ingredients"
  ),
  N(
    "en",
    "Solved my first hard problem on my own today. Took 3 hours and 11 wrong submissions but it's green. Going to sleep happy for once. #DSA",
    "the first one hits different. congrats!!",
    ["which topic?", "bet it's dp. it's always dp"],
    "11 wrong submissions is called testing in production"
  ),
  Q(
    "en",
    "First year here. Everyone keeps saying 'join clubs' but there are like 30 of them and all the inductions are in the same week. How did you guys pick?",
    "pick one technical and one fun. more than two and you'll attend none properly",
    ["go to the intro sessions and see where the seniors actually seem happy", "underrated advice honestly"],
    "i joined 5 in first year and left 4 by november. it's fine, nobody remembers",
    "whichever one gives food at the orientation"
  ),
  P(
    "en",
    "Be honest. When do you actually start studying for end sems?",
    ["Two weeks before", "The week of", "Night before", "During the paper"],
    "during the paper is too real",
    "night before but with full confidence",
    ["two weeks before people, who are you and why are you lying", "we exist, we just don't post"]
  ),
  N(
    "en",
    "campus wifi works perfectly in exactly one spot: the corridor outside the library washroom. there are 14 of us standing here right now. nobody is talking. we all understand. #CampusWifi",
    "the sacred corridor",
    "ours works only between 3 and 5 am. i have built my sleep schedule around it",
    ["someone should put chairs there", "and a charging point. dream big"]
  ),
  N(
    "en",
    "Got my first internship offer today. It's unpaid and remote and the company has 6 people but I don't care, somebody on this planet wants me to write code for them. #Internship",
    "everyone starts somewhere. congrats!",
    ["unpaid though? negotiate at least a stipend after month one", "easier said than done when it's your first one though"],
    "6 people means you'll actually ship things. good deal"
  ),
  M(
    "en",
    "me: i'll just check one notification\n\nalso me, 2 hours later: watching a man restore a rusty axe at 2am with a lab record due at 9",
    "the restoration videos are a trap",
    "why is this my exact life",
    "lab record due at 9 is a suggestion, surely"
  ),
  Q(
    "en",
    "Is it too late to start DSA in 3rd year? Placements are 8 months away and I've only done basic arrays and strings. Please be honest.",
    "not too late at all. 8 months with 2 problems a day is plenty",
    ["consistency matters way more than when you start. i began in 5th sem and it worked out", "this is reassuring, thanks"],
    "start with patterns, not random problems. sliding window, two pointers, then trees",
    "honest answer: late for the top 1%, perfectly fine for a good job"
  ),
  N("en", "attendance is at 74.6%. the cutoff is 75. i have never felt closer to and further from something at the same time #Attendance", "0.4% is one class. one. go", "so close you can smell the hall ticket", ["medical certificate season begins", "the campus doctor knows us all by name now"]),
  N(
    "en",
    "Night canteen uncle remembered my order without me saying anything. I think I've peaked. This is my biggest achievement this semester.",
    "that's a higher honour than dean's list",
    "he once gave me extra chutney and i almost cried",
    ["what's the order though", "has to be bun omelette. it's always bun omelette"]
  ),
  P(
    "en",
    "Group project roles. Which one are you?",
    ["Does everything", "Makes the slides", "Says 'looks good' on the group", "Appears on presentation day"],
    "i do everything and then also make the slides. it's a lifestyle",
    "'looks good' is a contribution and i stand by it",
    "presentation day people have the best communication skills somehow"
  ),
  N(
    "en",
    "Final year thought: I spent three years complaining about this place and now I walk slower on purpose so the days last longer.",
    "why would you post this at midnight",
    ["felt this. started taking photos of random corridors", "the canteen bench one is my wallpaper now"],
    "third year reading this and already scared"
  ),
  N(
    "en",
    "pro tip for juniors: the photocopy shop bhaiya knows the exam pattern better than any senior. respect him. tip him.",
    "he told me which units to skip last sem and he was right",
    "true keeper of knowledge"
  ),
  Q(
    "en",
    "Anyone building something on the side this semester? Looking for ideas that are not another todo app or a chat clone.",
    "making a tool that splits the mess bill by who actually ate. born from pain",
    ["timetable clash checker for electives. small but people actually use it", "this is a good one, scratch your own itch"],
    "a todo app, sorry"
  ),
  N("en", "Wrote 'I don't know but here is a diagram' in today's viva and the external laughed. I think that's a pass.", "a diagram is worth 5 marks minimum", "externals respect honesty more than a wrong answer", "i tried this and got 'draw it again'. results may vary"),
  N(
    "en",
    "the 8am lecture has 60 students enrolled and 9 present. the professor looked at us like survivors of something.",
    "the nine of you will be remembered",
    "ours just started teaching the fan",
    ["were you one of the nine or reporting from bed", "reporting from bed, obviously. same as me"]
  ),
  N(
    "en",
    "Hackathon update: 26 hours in, the demo works only if nobody touches the back button. We are not telling the judges about the back button. #Hackathon",
    "every winning project has a forbidden button",
    ["how did it go??", "also want to know. the back button story needs an ending"],
    "just tell them it's a design decision"
  ),
  Q(
    "en",
    "GATE or placements? I'm in 3rd year, core branch, average CGPA. I can't seem to prepare for both without doing badly at both.",
    "pick by what you want to do in 5 years, not by what your friends are doing",
    ["sit for placements, keep GATE as a backup with a light plan. many people do exactly this", "light plan for GATE doesn't really work though. it needs proper hours"],
    "talk to two seniors from each path. their regrets will tell you more than their advice"
  ),
  N("en", "laundry day is a myth. there is only 'i have no clean socks' day.", "the chair in my room is 80% clothes at this point", "sock inventory is the real calendar", ["i've started buying new socks instead", "this is how it starts"]),
  N(
    "en",
    "Shoutout to the friend who sits next to you in every exam hall for four years because of roll numbers. We never chose each other but here we are.",
    "roll number friends are the realest",
    "mine got married to my other roll number neighbour's cousin. it's a whole thing",
    "we have a group called 'adjacent'"
  ),
  P(
    "en",
    "Best time to actually get work done?",
    ["Early morning", "Afternoon", "After midnight"],
    "after midnight is the only time the group chats are quiet",
    ["early morning people are built different", "we just sleep at 10. it's not a superpower"]
  ),
  N(
    "en",
    "I asked a doubt in class today and three people messaged me after saying they had the same one. Ask the question. Someone else needs it too.",
    "needed this. i always wait for someone else to ask",
    "the professor also looked relieved honestly"
  ),
  M(
    "en",
    "resume: proficient in time management\n\nreality: submitted the assignment at 11:59:58",
    "two whole seconds to spare. that IS management",
    "the portal clock and i have trust issues"
  ),
  N(
    "en",
    "It rained during the evening and the whole campus smelled like wet mud and chai. Nobody was on their phone for about ten minutes. Rare.",
    "those ten minutes are why i'll miss this place",
    "and then the power went",
    ["chai and rain is undefeated", "add pakoda and it's a festival"]
  ),
  Q(
    "en",
    "How do you all deal with a roommate who has a completely different sleep schedule? Mine sleeps at 9pm and I come alive at 11.",
    "headphones, a small lamp, and moving to the common area after 11",
    ["talk once, properly. most of these fights are just things nobody said out loud", "true. we finally made a small list of rules and it's fine now"],
    "i became a morning person out of guilt. would not recommend"
  ),
  N("en", "My code worked on the first run and now I don't trust it.", "run it again. it knows you're watching", "that's not success, that's a bug with patience", "check if you're running the right file"),
  N(
    "en",
    "Fest week is over. I have 4 free t-shirts, no voice, a sprained ankle from the pro night crowd and zero assignments done. 10/10. #FestSeason",
    "the free t-shirt economy is real",
    ["how was pro night", "couldn't see the stage but i heard it with my whole body"],
    "attendance next week is going to be a crime scene"
  ),
  N(
    "en",
    "Things nobody tells you about final year: half your batch is already placed and relaxed, the other half is quietly panicking, and everyone eats lunch together pretending it's fine. #FinalYear #Placements",
    "the lunch table tension is so real",
    "being the unplaced one in a placed friend group is its own syllabus",
    ["it gets better. off campus worked out for me in march", "saving this comment"]
  ),
  Q(
    "en",
    "What's one elective you took that was actually worth it? Trying to avoid picking the 'easy grading' one again and learning nothing.",
    "took a design thinking one from another department. first time i enjoyed an assignment",
    "anything with a project instead of an end sem",
    ["intro to psychology. no regrets", "second this, it changed how i study too"]
  ),
  N("en", "the library AC is the only reason i have a 7+ cgpa", "half the library is there for the AC, the other half for the plug points", "summer attendance in the library tells its own story"),
  N(
    "en",
    "Cricket match on the common room TV tonight. 80 people, one screen, one guy who stands in front at every crucial ball. We love him anyway.",
    "every common room has that guy",
    ["the collective scream at a last over six is the best sound on campus", "the warden came to complain and stayed for two overs"]
  ),
  P(
    "en",
    "Which one hurts more?",
    ["Missing a grade by 1 mark", "Proxy getting caught", "Wifi dying mid submission", "Mess closed when you reach"],
    "one mark from an A has haunted me since second sem",
    "mess closed after walking in the rain. nothing compares"
  ),
  N(
    "en",
    "Told my parents I'm 'managing' when they asked about studies. That word is carrying my entire semester.",
    "'managing' and 'it's going on' are load bearing phrases",
    "my mom has decoded it. she now asks 'managing means how many backlogs'"
  ),
  N(
    "en",
    "Reminder that you can be bad at competitive programming and still be a good engineer. I ship things. I just can't do it in 30 minutes with a timer.",
    "said this in an interview once and the interviewer agreed",
    ["both are skills. one gets you the interview, the other keeps the job", "fair. annoying, but fair"],
    "needed to hear this today"
  ),
  Q(
    "en",
    "Is CAT prep along with final year placements realistic? I can give maybe 2 hours a day till the exam.",
    "2 hours daily is enough if you're regular with mocks. analysis matters more than the number of mocks",
    ["depends on your quant base. take a diagnostic mock first and then decide", "second this, the diagnostic saved me a month"]
  ),
  N("en", "someone in my lab group names every variable after food. today i debugged a function called biryani(paneer, lassi). i'm hungry and confused.", "at least it's memorable. mine uses a, aa, aaa", "does it return raita", ["i'd honestly review that code happily", "until you have to debug dal_final_2"]),
  N(
    "en",
    "Slept through an alarm, a backup alarm, and my friend knocking. Woke up exactly when the quiz ended. My body knows what it's doing.",
    "elite avoidance",
    "the body keeps the timetable"
  ),
  N(
    "en",
    "Small win: gave a seminar today without reading from the slides. My hands were shaking the whole time but apparently nobody noticed.",
    "nobody ever notices. everyone's busy worrying about their own turn",
    "that's a big win, not a small one"
  ),
  M(
    "en",
    "professor: this will not come in the exam\n\nthe exam: 15 marks, compulsory",
    "'not important' is a threat in disguise",
    ["i now study only the things they say are not coming", "bold strategy and it works"]
  ),
  Q(
    "en",
    "Laptop suggestions for a CS student on a tight budget? Mostly coding, some light ML, no gaming. Should I care more about RAM or processor?",
    "RAM first. 16gb if you can stretch, you'll thank yourself in 3rd year",
    "also check battery and keyboard, you'll be typing in classrooms with no plug points",
    ["for ML just use free cloud notebooks. don't pay for a GPU", "this. free notebooks carried my whole ML course"]
  ),
  N("en", "the group chat has 114 unread messages and they're all 'ok' and 'who is going'. nobody is going.", "and the one important message is buried at number 67", "'who is going' is asked by people who are also not going", "mute for one year, best decision of my degree"),
  N(
    "en",
    "Our club's first event had 12 people show up and 7 were organisers. Still counts. We start somewhere.",
    "5 real attendees is 5 more than zero",
    ["what kind of club?", "asking the real question. i'd show up if there's a quiz"],
    "keep going, our second event tripled"
  ),
  N(
    "en",
    "I miss home food so much that I got emotional looking at a photo of dal my mom sent on the family group.",
    "the family group food photos are psychological warfare",
    "two weeks till the break. hang in there"
  ),
  P(
    "en",
    "Notes situation this semester?",
    ["My own, colour coded", "Friend's notes", "Senior's PDF from 2019", "What notes"],
    "the 2019 senior pdf has carried four batches now",
    "colour coded people, please share"
  ),
  N(
    "en",
    "Backlog cleared. Third attempt. I'm not even embarrassed, I'm just free. #Backlog",
    "freedom!! well done",
    ["third time's the charm fr. which subject?", "my money is on maths 3"],
    "maths 3 is everybody's villain"
  ),
  N("en", "Why do the best conversations happen at 2am on the terrace with people you met only this semester", "because nobody is pretending at 2am", "terrace conversations should count as an elective", ["and you remember none of it clearly, just that it was good", "that's exactly it"]),
  Q(
    "en",
    "How do people find teammates for hackathons when their friend circle isn't into coding at all?",
    "post in the club groups, that's how i found mine. two of us had never met before day one",
    "go solo once. you'll meet people there",
    ["honestly posts like this one are how", "true. i'm in if anyone is forming a team for next month"]
  ),
  N(
    "en",
    "Interview experience: they asked me to explain my own project and I blanked on why I chose that database. Read your own resume before you walk in. Every single line. #InterviewExperience",
    "the 'why this and not that' question finishes people",
    "thanks for sharing. did they move you ahead?",
    ["happened to me with a library i'd added just to look cool", "resume driven development strikes again"]
  ),
  N("en", "one month into college: 'i'll never skip class'. three months in: 'what's the minimum attendance again'", "month six: 'is the minimum per subject or overall'", "the character arc of every student ever"),
  N(
    "en",
    "Power cut during end sem prep. 40 people studying under one emergency light in the corridor like it's 1950. Got more done than the whole week.",
    "corridor study sessions are weirdly productive",
    "no wifi no distraction. accidental focus mode"
  ),
  N(
    "en",
    "Unpopular opinion: the first-year common subjects are actually useful later. I laughed at engineering drawing and now I can't read a single diagram at my internship.",
    "strong disagree but respectfully",
    ["basic electrical saved me in a robotics project", "same with workshop. knowing how to use a file properly is a life skill"]
  ),
  Q(
    "en",
    "Anyone else feel like they're behind everyone? People in my batch have startups, research papers, 5 star ratings. I have a decent CGPA and a cactus.",
    "you're seeing everyone's highlights and comparing them to your whole day",
    ["the cactus is alive. that's more than most of us can say", "the cactus defence is solid"],
    "most of those startups are a landing page. you're fine"
  ),
  N("en", "the canteen raised chai by two rupees and the whole campus is discussing it like a budget session", "two rupees today, five tomorrow. we must stay alert", "i've seen less debate about actual fee hikes", "half cup option when"),
  N(
    "en",
    "Taught a junior recursion today using two mirrors facing each other in the common washroom. He got it. Peak teaching moment.",
    "this is better than any lecture i attended",
    "mirror recursion needs a base case or you're stuck in there forever"
  ),
  P(
    "en",
    "What are you doing after college?",
    ["Job", "Higher studies", "Own thing", "No idea yet"],
    "no idea is the honest majority",
    ["job first, figure out the rest later", "same. need to earn before i dream"]
  ),
  N(
    "en",
    "Found a dog sleeping on my scooter seat this morning. Walked to class instead. He looked like he needed it more.",
    "correct decision",
    "campus dogs own the place, we're just enrolled"
  ),
  N(
    "en",
    "Wrote 600 lines today and deleted 580 of them. The 20 that stayed are really good though.",
    "the deleting is the work",
    "net positive. that's a good day"
  ),
  Q(
    "en",
    "Is doing research under a professor in 2nd year worth it if I'm not sure about higher studies?",
    "yes if the prof actually gives you time. you learn how to read papers and that helps everywhere",
    ["worth it only if you get to work on something real. ask the seniors in that lab first", "agree, the lab seniors will tell you the truth in two minutes"]
  ),
  N("en", "fresher asked me where the 'old building' is. buddy, they're all the old building", "new building is the one built in 2004", "directions here are just 'near the big tree'", ["and there are six big trees", "you pick the wrong one first, always"]),
  N(
    "en",
    "Farewell planning committee meeting lasted 3 hours and the only decision taken was the name of the group chat.",
    "committee work in one line",
    ["what's the name though", "it's always some version of 'final FINAL'"]
  ),
  N(
    "en",
    "Three things that fixed my semester: sleeping before 1, keeping the phone outside the mosquito net, and one friend who checks if I ate.",
    "the third one is the important one",
    "phone outside the net is a level of discipline i can't reach"
  ),
  M(
    "en",
    "lab partner: i'll handle the report\n\nlab partner, 11pm before submission: so what was the experiment about",
    "i am this lab partner and i'm sorry",
    "every single time"
  ),
  Q(
    "en",
    "People who cook in their rooms on induction: what's the easiest thing that isn't instant noodles? Tired of mess dinners.",
    "poha. ten minutes and very hard to mess up",
    ["egg bhurji with bread", "khichdi in a small cooker, one vessel to wash"],
    "check if induction is even allowed, ours got taken away in a surprise check"
  ),
  N("en", "the seniors who said 'second year is chill' owe me an apology", "they say the same about third year. don't trust them", "second year is where the labs find you", "chill compared to what, is my question"),
  N(
    "en",
    "Played football after six months. Lungs gone in ten minutes. Legs gone in fifteen. Happiest I've been all month.",
    "evening football is therapy",
    "same story, except badminton and a broken racquet"
  ),
  N(
    "en",
    "To whoever returned my ID card to the security desk with a note saying 'nice photo lol': thank you and also how dare you",
    "the id card photo is everyone's secret shame",
    "good people still exist, and they're funny"
  ),
  P(
    "en",
    "First language you were taught in college?",
    ["C", "Python", "Java", "C++"],
    "C, with a compiler older than me",
    "python gang, and we still got pointers in the exam"
  ),
  N(
    "en",
    "Reached the exam hall and found out it was the wrong subject's day. So technically I am one full day early for once in my life.",
    "the most prepared you've ever been",
    "use the bonus day wisely (you won't)"
  ),
  N("en", "the feeling when the proxy works and the professor says 'everyone is present today, good'", "oscar level performance from the back bench", "the trick is to never celebrate out loud", "until he starts counting heads"),
  Q(
    "en",
    "How much does CGPA really matter for placements? Hearing very different things from different seniors.",
    "it matters as a cutoff. once you're above the line nobody asks again",
    ["depends on the company, some have strict cutoffs. don't let it fall below 7 if you can help it", "7 seems to be the magic number everywhere"],
    "matters more for higher studies than for jobs"
  ),
  N(
    "en",
    "Day 40 of telling myself I'll start going to the gym from Monday. It is Monday. I am posting this from bed.",
    "next monday is right there",
    "the gym will still exist tomorrow. probably"
  ),

  // ───────────────────────── Hinglish ─────────────────────────
  N(
    "hg",
    "mess wale bhaiya ne aaj paneer ke naam pe jo diya hai uska paneer se koi rishta nahi hai. door ka bhi nahi. #MessFood",
    "woh paneer nahi, paneer ki yaadein hain",
    ["hamare yahan paneer dhoondhne ka competition hota hai", "jo jeeta use ek aur tukda milta hai kya"],
    "phir bhi line sabse lambi usi din hoti hai"
  ),
  N(
    "hg",
    "kal raat 3 baje tak DSA kiya, subah 8 baje ki class miss, attendance 72%. ye kaisa trade off hai bhai #DSA",
    "DSA job dilayega, attendance degree. dono chahiye yahi toh dikkat hai",
    "raat ko DSA karne wale subah ke dushman hote hain"
  ),
  Q(
    "hg",
    "first year hoon, sab bol rahe hain coding start kar do. par kahan se? C++ ya python? koi seedha seedha bata do please",
    "jo college me padha rahe hain wahi pakad lo pehle. language baad me badal jaati hai",
    ["C++ le lo agar DSA karna hai, python agar projects banana hai", "dono ek saath mat karna bas"],
    "pehle ek language me 50 basic problems kar lo, phir sochna"
  ),
  P(
    "hg",
    "raat ke 1 baje bhookh lage toh?",
    ["Maggi", "Night canteen", "Roommate ka snacks", "So jao bhai"],
    "roommate ka snacks hi asli night canteen hai",
    "so jao wale log insaan nahi hain",
    ["maggi forever", "bina masale wali bhi chalegi us time"]
  ),
  N(
    "hg",
    "placement season me sabse zyada darr interview se nahi lagta, us dost se lagta hai jo har test ke baad bolta hai 'mera toh accha nahi gaya' aur phir select ho jata hai #Placements",
    "ye log har batch me hote hain",
    ["school me bhi yahi bolte the 'kuch nahi padha'", "aur phir topper"],
    "main wahi dost hoon, sorry"
  ),
  N("hg", "aaj professor ne bola 'ye toh tumne 11th me padha hoga'. sir 11th me toh main zinda rehne ki koshish kar raha tha", "11th me toh hum sirf coaching se ghar aur ghar se coaching the", "jo 11th me padha tha wo 12th me hi bhool gaye the", "sir ko lagta hai hum sab ko sab yaad hai"),
  N(
    "hg",
    "wifi ka ye haal hai ki assignment download hone me jitna time lagta hai utne me main khud likh deta",
    "hamare yahan wifi sirf naam ka hai",
    "mobile data hi asli campus network hai",
    ["raat ko 4 baje try karo, tab chalta hai", "4 baje uthne se accha assignment hi chhod doon"]
  ),
  Q(
    "hg",
    "backlog lag gayi hai 2nd sem me. placement me kitna farak padega? koi senior batao sach sach",
    "clear kar lo jaldi, active backlog nahi honi chahiye bas. history zyada log nahi dekhte",
    ["meri bhi thi, clear karke baith gaya placement me. tension mat lo", "same situation hai, ye padh ke relief mila"],
    "next attempt me nikal do, uske baad koi nahi poochta"
  ),
  N(
    "hg",
    "ghar se aate time mummy ne jo achaar aur namkeen diya tha wo 3 din me khatam. sirf 2 din mera tha, ek din poore floor ka",
    "ghar ka khana public property hota hai",
    ["dabba khulne ki awaaz se log aa jaate hain", "hamare yahan toh smell se"]
  ),
  N(
    "hg",
    "fest ki raat sab pro night me the aur main akela lab record likh raha tha. character development ho raha hai shayad",
    "ya phir bas time management kharab hai",
    "bhai pro night dobara nahi aayegi, record phir bhi likh jaata"
  ),
  M(
    "hg",
    "main: is sem pakka pehle din se padhunga\n\nmain, exam se ek raat pehle: syllabus kya hai bhai",
    "har sem ki same kahani",
    "syllabus poochne wala message 11 baje raat ko aata hai, guaranteed"
  ),
  N(
    "hg",
    "aaj pehli baar apna code bina error ke chala. 10 minute tak screen dekhta raha ki kuch toh galat hoga",
    "output check kar lena, wahi galat hoga",
    "ye feeling alag hi hai"
  ),
  Q(
    "hg",
    "off campus internship ke liye cold mail kaise likhte ho? 40 bhej chuka hoon, ek ka bhi reply nahi aaya",
    "chhota likho. 4 line me kya banaya hai aur unke kaam se kya connection hai. lamba mail koi nahi padhta",
    ["ek accha project link karo, resume baad me. aur follow up zaroor karo ek hafte baad", "follow up kabhi kiya hi nahi, try karta hoon"],
    "40 kam hai bhai, mera 120 ke baad aaya tha"
  ),
  N("hg", "attendance ke liye class jaana aur phir peeche baith ke so jaana, isko bolte hain hybrid mode", "body present, mind on flight mode", "peeche wali bench pe neend sabse acchi aati hai", ["bas kharrate mat lena", "ek baar liya tha, poori class ruk gayi thi"]),
  N(
    "hg",
    "chai tapri pe aaj ek junior ne poocha 'bhaiya 4 saal kaise nikle' aur mujhe sach me jawab nahi aaya. pata hi nahi chala yaar #FinalYear",
    "yahi sabse sahi jawab hai",
    ["final year me har chai emotional ho jaati hai", "aur har tapri wala apna lagne lagta hai"],
    "abhi 2nd year me hoon aur ye padh ke darr lag raha hai"
  ),
  P(
    "hg",
    "exam ke time sabse zyada kaam kya aata hai?",
    ["Senior ke notes", "Youtube playlist", "Topper dost", "Bhagwan bharose"],
    "youtube pe 2x speed, raat bhar",
    "topper dost ko exam ke time bahut log yaad karte hain",
    "last option hi final option hai"
  ),
  N(
    "hg",
    "roommate subah 5 baje uth ke padhta hai aur main 5 baje sota hoon. hum sirf shift change pe milte hain",
    "bed bhi share kar sakte ho is hisaab se",
    "24x7 room service chal rahi hai"
  ),
  N(
    "hg",
    "aaj mock interview me 'tell me about yourself' pe 5 second chup raha. 21 saal se khud ke saath hoon phir bhi kuch nahi pata",
    "sabse mushkil question yahi hai sach me",
    ["likh ke ek baar yaad kar lo, 60 second ka. phir automatic nikalta hai", "maine bhi yahi kiya tha, kaam karta hai"]
  ),
  N("hg", "canteen ka samosa 12 ka ho gaya. inflation ab personal lag raha hai", "12 ka samosa aur size wahi purana, balki chhota", "chutney toh free hai na abhi bhi", "hum log economy ka sabse bada indicator hain"),
  Q(
    "hg",
    "GATE ki taiyari 3rd year se start karna theek hai ya late hai? branch mechanical hai, coaching nahi le sakta abhi",
    "bilkul theek hai. standard books aur previous year papers kaafi hain, coaching zaroori nahi",
    ["pehle syllabus print karo aur maths + aptitude se shuru karo, wo scoring hai", "ye accha plan lag raha hai"],
    "roz 2 ghante bhi doge toh final year tak aaram se ho jayega"
  ),
  N(
    "hg",
    "sunday ko socha tha kapde dhounga, assignment karunga, room saaf karunga. kiya kya? 14 ghante soya. koi regret nahi",
    "sunday isi liye bana hai",
    "kapde agle sunday bhi wahin milenge"
  ),
  N(
    "hg",
    "India ka match aur kal subah quiz. common room me 60 log baithe hain aur sabke haath me notes hain jo koi nahi padh raha #Cricket",
    "notes sirf guilt kam karne ke liye hain",
    ["quiz har hafte aata hai, aisa match nahi", "ye line parents ko mat bolna bas"]
  ),
  N(
    "hg",
    "aaj lab me sir ne poocha 'ye circuit kisne banaya' aur poore group ne meri taraf dekha. galat tha isliye.",
    "credit kabhi nahi milta, blame hamesha",
    "group work ka asli matlab"
  ),
  M(
    "hg",
    "dost: bhai 5 minute me neeche aa\n\nwahi dost 40 minute baad: nikal raha hoon bas",
    "5 minute ek feeling hai, time nahi",
    "'bas nikal raha hoon' matlab abhi nahaya bhi nahi"
  ),
  Q(
    "hg",
    "koi batayega resume me projects kitne hone chahiye? mere paas 2 hain, dono course wale. kya ye kaafi hai fresher ke liye?",
    "2 acche projects 5 chhote se better hain. bas ek apna khud ka bana lo jo course ka na ho",
    ["jo likho wo andar tak pata hona chahiye, interview me wahi poochte hain", "sahi baat, wahi se toh phanste hain log"]
  ),
  N("hg", "hostel ka geyser subah 6 se 6:15 tak hi garam paani deta hai. sardi me ye 15 minute ke liye yudh hota hai #HostelLife", "6:16 pe pahunchne wale ka dukh alag hai", "sardi me nahaana waise bhi optional subject hai", ["balti me paani bhar ke line me rakh dete hain log raat ko hi", "ye advanced strategy hai"]),
  N(
    "hg",
    "club ka event organise kiya, 200 log aaye, sab khush. phir bhi raat ko bas wo ek mic kharab hone wala moment yaad aa raha hai",
    "organiser ka dimaag aise hi chalta hai. baaki kisi ko yaad bhi nahi hoga",
    "200 log bahut bada number hai, proud feel karo"
  ),
  N(
    "hg",
    "2 saal se soch raha tha open source me contribute karunga. aaj ek typo fix ka PR merge hua. chhota hai par mera hai. #OpenSource",
    "typo se hi sab shuru karte hain. badhai!",
    ["ab next issue uthao, momentum mat todna", "good first issue label se dhoondho, aasan milte hain"]
  ),
  P(
    "hg",
    "college me sabse bada jhooth?",
    ["Kal se padhunga", "5 min me aaya", "Bas ek episode", "Is baar proxy nahi"],
    "'kal se padhunga' undefeated hai",
    "ek episode kabhi ek nahi hota"
  ),
  N(
    "hg",
    "papa ne phone pe poocha beta padhai kaisi chal rahi hai. maine bola chal rahi hai. dono ko pata hai kaun chal raha hai aur kaun nahi",
    "ye conversation har ghar me same hai",
    "'chal rahi hai' national answer hai"
  ),
  N("hg", "jis din main class jaata hoon usi din sir attendance nahi lete. ye coincidence nahi ho sakta", "aur jis din nahi jaate us din surprise test", "sir ko pata chal jaata hai shayad", "mera bhi yahi record hai, 100 percent"),
  Q(
    "hg",
    "service based company ka offer le loon ya off campus ke liye wait karun? final year hai, family ko bhi job chahiye jaldi",
    "offer le lo. haath me offer ho toh off campus bhi shaanti se try kar sakte ho",
    ["offer chhodna mat. tayyari saath me chalti rehti hai, bahut logon ne aise hi switch kiya hai", "haan, maine bhi yahi kiya tha"],
    "kuch na hone se kuch hona hamesha better hai"
  ),
  N(
    "hg",
    "aaj group study ke naam pe 6 log ikatthe hue. 4 ghante me ek numerical solve hua aur 3 plate momos",
    "group study ka success rate yahi hai",
    ["momos count hi asli output hai", "ek numerical bhi bonus hai waise"]
  ),
  N(
    "hg",
    "night canteen wale bhaiya ko pata hai kaun kab break up se guzar raha hai. order se pehchan lete hain",
    "extra cheese maggi matlab kuch toh hua hai",
    "unke paas poore campus ka data hai"
  ),
  N("hg", "viva me sir ne poocha 'aur kuch aata hai?' aur main sach bol ke aa gaya", "imaandaari ke 2 marks toh milne chahiye", "maine bola 'sir naam aata hai apna'", "sach bolne wale viva me kam hi bachte hain"),
  N(
    "hg",
    "first year walo, ek cheez yaad rakhna: jo senior sabse zyada gyaan deta hai uski khud ki CGPA pooch lena pehle",
    "sach kadwa hota hai",
    ["gyaan free hai isliye sab dete hain", "aur sabse zyada wahi jinka khud ka plan nahi chala"]
  ),
  Q(
    "hg",
    "hackathon me pehli baar ja raha hoon, team me sab beginner hain. kya expect karein? jeetne ka toh scene nahi hai",
    "jeetne mat jao, kuch chhota sa poora bana ke aao. demo chalna chahiye bas",
    ["idea simple rakho aur pehle 2 ghante me decide kar lo. log idea pe hi 10 ghante nikal dete hain", "ye sabse zaroori point hai"],
    "raat ka khana free milta hai, wahi jeet hai"
  ),
  N(
    "hg",
    "aaj library me itni shaanti thi ki maine sach me padh liya. 3 ghante. khud pe shak ho raha hai",
    "exam aa rahe hain, body ko pata chal gaya",
    "kaunsa floor? mujhe bhi wahi baithna hai"
  ),
  N("hg", "bhai ye 'attendance shortage list' me naam aana bhi ek tarah ki fame hai", "notice board pe naam aana chhoti baat nahi hai", "hum toh har sem featured rehte hain", ["list me top 3 me aaya tha ek baar", "ye toh achievement hai resume wali"]),
  P(
    "hg",
    "cricket ya football, campus pe kya zyada chalta hai?",
    ["Cricket", "Football", "Badminton", "Sirf mobile games"],
    "ground cricket walo ka hi hota hai hamesha",
    ["football wale shaam 5 baje ke baad raaj karte hain", "jab tak cricket ki ball beech me na aa jaye"]
  ),
  N(
    "hg",
    "internship ka pehla din: laptop setup me poora din gaya. doosra din: access nahi mila. teesra din: meeting me baitha jahan kuch samajh nahi aaya. sab normal hai na?",
    "bilkul normal. pehla hafta aisa hi hota hai sabka",
    ["meeting me bas sir hilate raho, 2 hafte me samajh aane lagta hai", "sir hilana bhi ek skill hai"]
  ),
  N(
    "hg",
    "exam hall me jab invigilator peeche khada ho jata hai toh jo aata hai wo bhi bhool jaata hoon",
    "wo jaan boojh ke karte hain",
    "aur phir copy me jhaankte bhi hain"
  ),
  N(
    "hg",
    "chhutti me ghar gaya tha, 10 din me 3 kilo badha. wapas aake mess ka khana dekha, 3 din me wapas normal",
    "mess is the best diet plan",
    "ghar ka khana aur mess, dono extreme hain"
  ),
  Q(
    "hg",
    "CAT ke liye quant weak hai, non engineering background se hoon. kahan se shuru karun? mocks abhi dene chahiye ya pehle basics?",
    "pehle basics, arithmetic sabse pehle. ek mahine baad mocks shuru karo",
    ["ek mock abhi de do sirf level dekhne ke liye, score pe dhyan mat dena", "haan diagnostic se hi pata chalta hai kahan khade ho"]
  ),
  N("hg", "poora semester 'baad me dekhte hain' bola. ab baad aa gaya hai", "baad hamesha exam se ek hafta pehle aata hai", "ye line itni sahi hai ki darr lag raha hai"),
  N(
    "hg",
    "aaj ek junior ne 'sir' bol diya. bhai main bas 2 saal bada hoon, itna bhi buddha nahi hua",
    "pehli baar sunke jhatka lagta hai",
    "ab toh aadat daal lo sir"
  ),
  N(
    "hg",
    "side project pe 3 mahine lagaye, launch kiya, 11 users aaye. unme 6 mere dost hain aur 1 meri mummy. phir bhi accha lag raha hai #SideProject",
    "4 asli users bhi kam nahi hote",
    ["mummy sabse loyal user hai", "mummy ka retention rate 100 percent"],
    "kya banaya hai batao toh"
  ),
  M(
    "hg",
    "syllabus: 5 units\n\npadha: 1 unit\n\nconfidence: 5 units",
    "confidence hi sab kuch hai",
    "result ke din ye confidence kahan jaata hai"
  ),
  N(
    "hg",
    "barish me bheegte hue canteen tak gaya sirf ye sunne ke liye ki chai khatam ho gayi",
    "isse bada dukh nahi hai",
    "ye toh dhokha hai"
  ),
  Q(
    "hg",
    "roommate ke saath kharche kaise split karte ho? har baar main hi pay karta hoon aur maangne me ajeeb lagta hai",
    "ek note bana lo dono ka, mahine ke end me hisaab. maangna nahi padta, list bol deti hai",
    ["seedha bol do ek baar, dosti me itna toh chalta hai. chup rehne se hi kharab hota hai", "sahi hai, seedha bolna hi best hai"]
  ),
  N("hg", "8:30 ki class ke liye 8:25 pe uthna aur 8:32 pe pahunch jaana, ye talent resume me kyun nahi likh sakte", "7 minute me ready, ye toh operations skill hai", "brush bhi kiya ya wo bhi skip", "hum log 8:29 wale hain, tum toh early ho"),
  N(
    "hg",
    "placement ho gaya aaj. ghar pe phone kiya toh mummy ro di, papa ne bas 'theek hai' bola par awaaz se pata chal gaya. bas yahi tha. #Placed",
    "bahut bahut badhai bhai. ye moment yaad rahega",
    "papa ka 'theek hai' sabse bada compliment hota hai",
    ["padh ke aankh me kuch chala gaya", "same yaar"],
    "party kab hai"
  ),
  N(
    "hg",
    "exam ke ek din pehle dost ne bola 'unit 4 nahi aayega, pakka'. aaj paper me unit 4 se 30 marks. dosti khatre me hai",
    "aise doston se saavdhan",
    ["source kya tha uska", "source hamesha 'feel aa rahi hai' hota hai"]
  ),
  P(
    "hg",
    "sabse mushkil kya hai?",
    ["Subah uthna", "Mess ka khana", "Group project", "Ghar ki yaad"],
    "ghar ki yaad pe click kiya aur ab udaas hoon",
    "group project me subah uthna, combo"
  ),
  N(
    "hg",
    "aaj pata chala jis senior se main 2 saal se notes le raha hoon wo khud kisi aur ke notes the. poori parampara hai",
    "notes ki bhi family tree hoti hai",
    "original likhne wala kaun tha ye koi nahi jaanta"
  ),
  N("hg", "exam me jitna likhta hoon utna toh maine poore sem me nahi padha"),
  Q(
    "hg",
    "ML seekhna hai par maths se darr lagta hai. kya bina heavy maths ke start kar sakte hain?",
    "start kar sakte ho, pehle cheezein bana ke dekho. maths baad me khud zaroorat lagegi tab padhna",
    ["linear algebra aur probability ka basic kar lo bas, utna kaafi hai shuru ke liye", "ye do topic manageable lag rahe hain"],
    "darr sabko lagta hai, phir bhi ho jaata hai"
  ),
  N(
    "hg",
    "farewell me jis senior ne sabse zyada daanta tha wahi sabse zyada roya. samajh gaya bhai tu dil ka accha tha",
    "strict seniors hi sabse emotional nikalte hain",
    "ab hum bhi wahi senior ban rahe hain dheere dheere"
  ),
  N(
    "hg",
    "auto wale ne station se campus tak ke 250 maange. bhaiya main student hoon, investor nahi",
    "student bolne ke baad 240 karte hain",
    ["share auto hi sahara hai", "usme 9 log aur ek bakri bhi hoti hai"]
  ),
  N("hg", "kal presentation hai aur abhi tak sirf title slide bani hai. font accha hai waise", "font accha hai toh aadha kaam ho gaya", "'thank you' slide bhi bana lo, do ho jayengi", ["raat 2 baje tak ban jaati hai hamesha", "aur 9 baje present bhi ho jaati hai, pata nahi kaise"]),
  N(
    "hg",
    "DSA sheet ka 100 wa question ho gaya aaj. 350 baaki hain par 100 toh hua. chhoti jeet bhi jeet hai #DSA",
    "100 bada milestone hai, lage raho",
    ["ab revision bhi karte rehna, warna pehle 30 bhool jaoge", "sahi baat, main array wale already bhool gaya"]
  ),
  Q(
    "hg",
    "final year project ke liye guide ka reply hi nahi aa raha 2 hafte se. kya karun? review paas aa raha hai",
    "cabin ke bahar jaake khade ho jao, mail se kuch nahi hota. sach me",
    ["class ke turant baad pakdo. aur jo bhi kaam kiya hai print karke le jao", "print wala point sahi hai, kaam dikhta hai toh sunte hain"]
  ),
  N(
    "hg",
    "sardi aa gayi hai aur ab subah ki class jaana ek moral question ban gaya hai",
    "razai aur attendance ki ladai me razai jeetti hai",
    "nahaana optional ho chuka hai already"
  ),
  N(
    "hg",
    "aaj mess me gulab jamun tha. 2 saal me pehli baar line me kisi ne dhakka nahi diya, sab itne khush the",
    "meetha sabko insaan bana deta hai",
    "ek hi mila hoga par, wo bhi chhota"
  ),
  N("hg", "mere laptop ka charger aur meri zindagi dono ek hi angle pe kaam karte hain", "charger pe tape ki 3 layer hai mere", "us angle ko dhoondhna hi roz ka pehla task hai", "hil gaya toh sab khatam"),
  P(
    "hg",
    "group me assignment kaun banata hai?",
    ["Main hi hamesha", "Jo topper hai", "Last year wala copy", "Koi nahi, sab dekhte hain"],
    "last year wala copy sabse reliable team member hai",
    "'main hi hamesha' wale log ek doosre ko yahan mil gaye"
  ),
  N(
    "hg",
    "pehle saal me socha tha college me band banaunga, guitar seekhunga. teesre saal me hoon, guitar almirah ke upar hai, us pe dhool ki ek layer hai jiska bhi ab naam rakh diya hai",
    "har floor pe ek aisa guitar hai",
    "naam kya rakha hai dhool ka"
  ),
  N(
    "hg",
    "result aaya. pass ho gaya sab me. itni khushi toh 10th me 90 aane pe bhi nahi hui thi",
    "college me pass hona hi topper hona hai",
    "all clear party banti hai"
  ),
  Q(
    "hg",
    "club me core team ke liye apply karun ya padhai pe focus karun? 2nd year hai, dono karne ka mann hai par time nahi",
    "ek sem try kar lo. nahi sambhla toh chhod dena, koi bura nahi maanta",
    ["core team me kaam bahut hota hai par log wahin se milte hain. mujhe internship bhi ek club senior se mili thi", "ye angle socha nahi tha"]
  ),
  N("hg", "roommate ne aaj room saaf kiya. kuch toh gadbad hai, ya toh parents aa rahe hain ya kuch toda hai", "ya phir kuch dhoondh raha tha", "teesra option: usne tumhara kuch kha liya hai", ["photo le lo, saboot rahega ki ek din room saaf tha", "dobara nahi hoga ye"]),
  N(
    "hg",
    "bus se utarte hi wahi campus gate, wahi chai wala, wahi kutta. ghar se aane ka dukh tha par ye sab dekh ke thoda theek laga",
    "doosra ghar ban hi jaata hai dheere dheere",
    "kutte ne pehchana ki nahi"
  ),
  N(
    "hg",
    "aptitude test me time, speed, distance ka question aaya. train ki speed nikal li, apni nahi badha paaya. 12 question chhoot gaye",
    "aptitude me speed hi sab kuch hai",
    ["roz 20 minute timer laga ke practice karo, farak dikhta hai", "aaj se shuru"]
  ),
  M(
    "hg",
    "mess menu: shahi paneer, jeera rice, raita\n\nthali me: wo teeno, par ek hi rang ke",
    "menu likhne wale ko alag se award do",
    "naam shahi, kaam sarkari"
  ),
  N(
    "hg",
    "aaj ek problem pe 4 ghante lagaye. bug ye tha ki maine 'i' ki jagah 'j' likha tha. 4 ghante.",
    "i aur j ne kitni zindagiyan kharab ki hain",
    "kam se kam mil toh gaya, mera abhi tak nahi mila"
  ),
  Q(
    "hg",
    "koi bata sakta hai english speaking kaise improve karein? interview me sochta hindi me hoon aur bolte time atak jaata hoon",
    "roz 10 minute khud se english me bolo, awaaz nikaal ke. ajeeb lagega par kaam karta hai",
    ["apne project ka explanation english me likh ke 5 baar bol lo. interview me wahi toh poochte hain", "ye practical hai, karta hoon"],
    "atakna theek hai, rukna mat. interviewer clarity dekhta hai accent nahi"
  ),
  N("hg", "jis subject ka naam tak theek se nahi pata tha usme sabse zyada marks aaye. system samajh nahi aata", "jisme sabse zyada mehnat ki usme sabse kam aaye honge, pakka", "copy check karne wale ka mood accha tha us din", "sawaal mat karo, le lo chup chaap"),
  N(
    "hg",
    "aaj terrace pe 6 log baithe the, kisi ke paas plan nahi tha life ka. phir bhi sabko lag raha tha sab ho jayega. accha laga",
    "aisi raatein hi yaad rehti hain",
    "ho jayega sach me"
  ),
  N(
    "hg",
    "lab ke computer me abhi bhi wahi purana OS hai aur usme ek game hai jo poori class sir ke aane tak khelti hai",
    "wo game hi lab ka asli syllabus hai",
    "high score kiska hai tumhare yahan"
  ),
  P(
    "hg",
    "ghar kab ja rahe ho?",
    ["Exam ke agle din", "Ticket nahi mila", "Internship hai, nahi ja raha", "Ghar hi college ke paas hai"],
    "ticket nahi mila gang, waiting list 80",
    "day scholars ko ye dard kabhi samajh nahi aayega"
  ),
  N(
    "hg",
    "bhai log ek request hai. washroom ki balti apni jagah wapas rakh diya karo. itna hi maang raha hoon zindagi se",
    "balti chor har floor pe hai",
    "aur mug bhi. mug kahan jaate hain koi nahi jaanta"
  ),
  N("hg", "resume me 'team player' likha hai. group project me maine sirf group ka naam suggest kiya tha", "naam accha tha toh contribution hai", "branding bhi kaam hota hai bhai", "maine toh group ka photo lagaya tha, wo bhi kaam hai"),
  Q(
    "hg",
    "web dev seekh raha hoon, HTML CSS ho gaya. ab JS pe atka hoon, tutorial dekh ke samajh aata hai par khud se kuch nahi banta. normal hai?",
    "bilkul normal. tutorial band karo aur ek chhoti cheez khud banao, calculator ya quiz. atkoge tab hi seekhoge",
    ["isko tutorial hell bolte hain, sab phanste hain. bahar nikalne ka ek hi tareeka hai, bina dekhe banana", "naam sun ke hi relate ho gaya"]
  ),
  N(
    "hg",
    "exam khatam hone ke baad wali neend, uska koi comparison nahi hai. 16 ghante soya aur uth ke phir so gaya",
    "saal ki sabse acchi neend",
    "post exam coma"
  ),
  N(
    "hg",
    "aaj pehli baar poori class ne milke mass bunk kiya. unity dekh ke aankhein bhar aayi. bas ek banda chala gaya class",
    "wo ek banda har class me hota hai",
    ["uska kya kiya phir", "kuch mat bolo use, wahi baad me notes bhejta hai"]
  ),
  N("hg", "sem ke shuru me 5 pen kharide the. ab ek bhi nahi hai aur jo likh raha hoon wo kiska hai mujhe nahi pata", "pen ka koi maalik nahi hota college me", "exam hall me pen maangne wala main hi hoon hamesha", ["wo pen mera hai shayad", "ab nahi raha"]),
  N(
    "hg",
    "seniors ke placement stories sunke lagta hai sab easy hai. phir khud baithta hoon toh first round me hi bahar. koi nahi batata ki wo khud kitni baar reject hue the",
    "sab apni jeet batate hain, 15 rejection koi nahi batata",
    ["main 9 company se reject hua tha 10vi se pehle. chalta hai, lage raho", "ye sunna zaroori tha aaj"]
  ),
  N(
    "hg",
    "canteen me aaj naya item aaya 'chinese bhel'. na wo chinese hai na bhel. par kha liya, theek tha",
    "campus fusion food alag hi category hai",
    "theek tha matlab kal phir khaoge"
  ),
  Q(
    "hg",
    "day scholar hoon, roz 2 ghante travel me jaate hain. is time ka kya karun? padhna toh ho nahi pata bus me",
    "audio wali cheezein suno, podcast ya lecture. aankh band karke bhi ho jaata hai",
    ["main bus me sirf revision karta hoon, flashcards phone pe. naya kuch nahi", "flashcards accha idea hai"],
    "so jao bhai, wo bhi productive hai"
  ),
  N("hg", "ye jo log exam ke baad answers discuss karte hain, inko alag gate se bahar nikaalna chahiye", "'tera 3rd ka answer kya aaya' sunte hi main bhaag jaata hoon", "kaan band karke nikalna padta hai", "jo ho gaya so ho gaya, ab kyun dukhi karna"),
  N(
    "hg",
    "aaj tapri pe chai peete peete ek dost ne bataya uska startup idea. kal subah tak hum sab bhool jayenge par us 20 minute ke liye hum sab founder the",
    "tapri pe har hafte ek unicorn banta hai",
    "aur subah 8 baje ki class me toot jaata hai"
  ),
  N(
    "hg",
    "mummy ne video call pe room dekh liya. ab har call ki shuruaat 'room saaf kiya?' se hoti hai",
    "camera ka angle fix rakho, sirf deewar dikhe",
    "meri mummy ne toh roommate ko hi phone kar diya tha"
  ),
  N("hg", "kal se pakka. (ye kal wala post hai, kal bhi yahi likha tha)"),

  // ───────────────────────── Hindi (Devanagari) ─────────────────────────
  N(
    "hi",
    "आज मेस में खीर बनी थी। दो साल में पहली बार किसी ने खाने की तारीफ़ की और रसोइया भैया शरमा गए।",
    "खीर वाले दिन पूरा कैंपस खुश रहता है",
    ["भैया को बोलना चाहिए था, हर हफ्ते बनाओ", "बोलो तो हँस के टाल देते हैं"]
  ),
  N("hi", "परीक्षा से एक रात पहले जो आत्मविश्वास आता है, वो अगर पूरे सेमेस्टर रहता तो मैं टॉपर होता।", "वो आत्मविश्वास नहीं, घबराहट का दूसरा नाम है", "और परीक्षा हॉल में घुसते ही गायब हो जाता है", "हर सेमेस्टर यही सोचता हूँ"),
  Q(
    "hi",
    "पहले साल में हूँ और घर की बहुत याद आती है। धीरे धीरे ठीक हो जाता है क्या? सीनियर लोग बताइए।",
    "हो जाता है। पहले दो महीने सबसे मुश्किल होते हैं, फिर दोस्त बन जाते हैं",
    ["रोज़ शाम को कमरे से बाहर निकलो, खेलने या टहलने। अकेले बैठने से और याद आती है", "ये सच है, बाहर निकलने से ही मेरा ठीक हुआ था"],
    "हम सब इससे गुज़रे हैं, तुम अकेले नहीं हो"
  ),
  N(
    "hi",
    "सुबह आठ बजे की क्लास और सर्दी का मौसम। रज़ाई से निकलना इस देश की सबसे कठिन परीक्षा है। #HostelLife",
    "इसमें मेरा बैकलॉग चल रहा है",
    "रज़ाई के सामने हाज़िरी हार जाती है"
  ),
  P(
    "hi",
    "चाय या कॉफ़ी?",
    ["चाय", "कॉफ़ी", "दोनों", "बस पानी"],
    "चाय के बिना तो दिन शुरू ही नहीं होता",
    ["कॉफ़ी सिर्फ़ परीक्षा की रात के लिए है", "और चाय बाकी तीन सौ चौंसठ दिन"]
  ),
  N(
    "hi",
    "आज लाइब्रेरी में एक पुरानी किताब मिली जिसके पहले पन्ने पर किसी ने 1998 में लिखा था, 'ये विषय कभी समझ नहीं आएगा'। भाई, आज भी नहीं आया।",
    "कुछ चीज़ें कभी नहीं बदलतीं",
    "उस सीनियर को प्रणाम"
  ),
  N("hi", "दोस्त ने कहा पाँच मिनट में आ रहा हूँ। मैंने चाय मँगवा ली, पी ली, और दूसरी भी मँगवा ली।", "तीसरी भी मँगवा लो, अभी समय लगेगा", "पाँच मिनट वाले दोस्त सबके पास हैं", ["चाय का बिल उसी से लेना", "यही सही सज़ा है"]),
  N(
    "hi",
    "प्लेसमेंट की तैयारी में सबसे मुश्किल चीज़ कोडिंग नहीं है, रोज़ बैठना है।",
    "यही सच है, रोज़ बैठ जाओ तो आधा काम हो गया",
    ["मैंने दो लोगों के साथ समय तय कर लिया है, अब बैठना पड़ता है", "ये तरीका अच्छा है, मैं भी साथी ढूँढता हूँ"]
  ),
  Q(
    "hi",
    "हिंदी माध्यम से पढ़ा हूँ, क्लास में सब अंग्रेज़ी में बोलते हैं तो सवाल पूछने में झिझक होती है। क्या करूँ?",
    "हिंदी में ही पूछ लो, ज़्यादातर प्रोफ़ेसर को कोई दिक्कत नहीं होती। सवाल अच्छा होना चाहिए, भाषा नहीं",
    ["मैं भी हिंदी माध्यम से था। एक साल में सब ठीक हो गया, बस बोलते रहो", "ये सुनकर हिम्मत मिली"],
    "क्लास के बाद अलग से पूछना शुरू करो, फिर धीरे धीरे क्लास में"
  ),
  N(
    "hi",
    "रात के दो बजे छत पर बैठकर दोस्तों के साथ जो बातें होती हैं, वो किसी क्लास में नहीं सिखाई जातीं।",
    "और यही सबसे ज़्यादा याद रहती हैं",
    "बस सुबह की क्लास छूट जाती है"
  ),
  N("hi", "आज पूरे दिन बिजली नहीं थी तो सब लोग बाहर बैठकर बातें करने लगे। अच्छा लगा, कभी कभी होना चाहिए।", "बिजली गई तो लोग मिले", "हमारे यहाँ भी ऐसा हुआ था, सबने मिलकर गाने गाए", "फ़ोन की बैटरी खत्म होते ही सब इंसान बन जाते हैं"),
  N(
    "hi",
    "नतीजा आ गया। सब विषय में पास। घर पर फ़ोन किया तो माँ ने पूछा, 'अंक कितने आए?' माँ, पास हो गया, यही बहुत है।",
    "पास होना ही असली उपलब्धि है",
    "माँ को अंक ही चाहिए, हमेशा"
  ),
  M(
    "hi",
    "मैं: आज से पढ़ाई शुरू\n\nबिस्तर: आ जाओ, बस पाँच मिनट",
    "बिस्तर कभी नहीं हारता",
    "पाँच मिनट से तीन घंटे का सफ़र"
  ),
  N(
    "hi",
    "अंतिम वर्ष में आकर समझ आया कि जिन चीज़ों की शिकायत करता था, उन्हीं की सबसे ज़्यादा याद आएगी। मेस की लाइन भी।",
    "मेस की लाइन में ही तो सारी दोस्ती हुई थी",
    ["ये पढ़कर मन भारी हो गया", "मेरा भी"]
  ),
  Q(
    "hi",
    "गेट की तैयारी के साथ कॉलेज की पढ़ाई कैसे संभालते हो? दोनों का पाठ्यक्रम अलग लगता है।",
    "ज़्यादातर विषय वही हैं, बस गहराई अलग है। कॉलेज के विषय को ही गेट के स्तर पर पढ़ लो",
    ["हर हफ्ते एक विषय पकड़ो और पुराने प्रश्न हल करो। अलग से समय निकालना मुश्किल है", "हाँ, पुराने प्रश्न ही सबसे काम आते हैं"]
  ),
  N("hi", "कैंटीन के समोसे का आकार हर महीने थोड़ा छोटा हो रहा है। मैं नाप रहा हूँ।", "नाप का पूरा हिसाब चाहिए हमें", "दाम बढ़ रहा है और आकार घट रहा है", "आलू भी कम होता जा रहा है अंदर"),
  N(
    "hi",
    "आज पहली बार मंच पर कविता पढ़ी। हाथ काँप रहे थे पर तालियाँ मिलीं। अब लग रहा है फिर से पढ़ूँगा।",
    "बहुत बढ़िया! पहली बार सबसे मुश्किल होता है",
    "अगली बार बताना, सुनने आएँगे"
  ),
  N(
    "hi",
    "क्रिकेट का मैच था और कल परीक्षा। पूरे कॉमन रूम ने तय किया कि पहले मैच, फिर देखेंगे। हम जीत गए, परीक्षा का कल पता चलेगा।",
    "सही प्राथमिकता",
    "मैच की जीत से परीक्षा का दुख कम हो जाएगा"
  ),
  P(
    "hi",
    "पढ़ाई कहाँ सबसे अच्छी होती है?",
    ["लाइब्रेरी", "अपना कमरा", "दोस्त का कमरा", "कहीं नहीं"],
    "दोस्त के कमरे में पढ़ाई छोड़कर सब होता है",
    "लाइब्रेरी, क्योंकि वहाँ सोना मना है"
  ),
  N("hi", "जिस दिन छाता लेकर नहीं जाता, उसी दिन बारिश होती है। ये अब विज्ञान है।"),
  N(
    "hi",
    "आज एक जूनियर को वही सलाह दी जो मुझे तीन साल पहले मिली थी और जो मैंने कभी नहीं मानी।",
    "परंपरा चलती रहनी चाहिए",
    "वो भी नहीं मानेगा, और अपने जूनियर को यही देगा"
  ),
  Q(
    "hi",
    "छोटे शहर से हूँ, यहाँ सब बहुत आगे लगते हैं। कोडिंग, बोलना, सब कुछ। कैसे बराबरी करूँ?",
    "बराबरी मत करो, बस रोज़ थोड़ा सीखो। एक साल बाद फ़र्क नहीं दिखेगा, सच में",
    ["मैं भी ऐसे ही आया था। जो आगे लगते हैं उनसे ही पूछना शुरू करो, ज़्यादातर मदद कर देते हैं", "सही बात, पूछने का डर ही सबसे बड़ी रुकावट है"],
    "शुरुआत कहाँ से हुई ये कोई नहीं देखता, कहाँ पहुँचे ये देखते हैं"
  ),
  N("hi", "मेरी नींद और मेरा टाइमटेबल, दोनों एक दूसरे को नहीं जानते।"),
  N(
    "hi",
    "आज शाम पूरा बैच मैदान में था। कोई खेल रहा था, कोई बस बैठा था। ऐसी शामें कम बची हैं।",
    "इन्हें जी लो, बाद में यही याद आएँगी",
    "तस्वीर ली कि नहीं"
  ),
  N(
    "hi",
    "पहला प्रोजेक्ट पूरा हुआ। चलता है, बस कभी कभी। पर मेरा है।",
    "कभी कभी चलना भी शुरुआत है",
    "बधाई! अगला वाला हमेशा चलेगा"
  ),
  N("hi", "प्रोफ़ेसर ने कहा, 'कोई सवाल?' पूरी क्लास चुप। फिर कहा, 'तो सब समझ गए?' पूरी क्लास और चुप।", "चुप्पी का मतलब कोई नहीं समझता", "जो सवाल पूछे उसे सब ऐसे देखते हैं जैसे उसने कुछ गलत कर दिया", "हर क्लास की यही कहानी है"),

  // ───────────────────────── Tamil (Latin script) ─────────────────────────
  N(
    "ta",
    "mess la innaiku sambar ah illa rasam ah nu theriyala da. rendum ore colour, ore taste. namma life maari",
    "adhu sambar rasam hybrid machan",
    ["enga mess la curd rice mattum dhan nambalam", "curd rice never disappoints"]
  ),
  N(
    "ta",
    "arrear clear aagiduchu!! moonu attempt ku apram. amma kitta sonnen, 'ippo dhan da nimmadhi' nu sonnanga",
    "semma da, treat eppo",
    "amma oda nimmadhi dhan mukkiyam"
  ),
  Q(
    "ta",
    "placement ku aptitude romba weak ah irukku. eppadi start pannanum? yaaravadhu sollunga pa",
    "daily oru 20 questions timer vechu pannu. oru maasam la difference theriyum",
    ["first percentages, ratios, time and work mudichidu. adhu dhan adhigama varum", "naanum innaiku lendhu start panren"]
  ),
  N("ta", "8 mani class ku 7:55 ku ezhundhu 8:05 ku ulla porathu oru kalai. enakku adhu theriyum", "10 nimisham la ready aagradhu oru talent dhan", "brush pannuviya illa adhuvum skip ah", "naan 8:10 ku dhan ulla poven, nee early da"),
  P(
    "ta",
    "night la padikanum na enna venum?",
    ["Tea", "Coffee", "Songs", "Thookam dhan varum"],
    "filter coffee illama onnum nadakadhu",
    "thookam dhan varum option ku en vote"
  ),
  N(
    "ta",
    "final year la irukken. indha canteen, indha bench, indha friends. innum konjam naal dhan. yosicha kashtama irukku",
    "feel aagudhu machi. photos eduthu vechuko",
    "reunion ku ellarum varanum, promise"
  ),
  N(
    "ta",
    "innaiku lab la output vandhuchu. first time. sir kooda surprise aagitaru",
    "sir oda reaction dhan best part",
    "record la ezhudhi vechuko, history da"
  ),
  M(
    "ta",
    "naan: indha sem first day lendhu padipen\n\nexam ku mundhina naal: syllabus enna da",
    "ellarum ore maari dhan",
    "syllabus kekura message night 11 ku varum"
  ),

  // ───────────────────────── Telugu (Latin script) ─────────────────────────
  N(
    "te",
    "mess lo eeroju kuda ade pappu. pappu ki maa meeda entha prema ante roju vastundi",
    "pappu lekapothe mess ye ledu ra",
    ["maa daggara aithe pappu lo pappu vethakali", "neellu matrame untayi, same"]
  ),
  N(
    "te",
    "backlog clear ayyindi mowa!! mudu attempts tarvata. intlo cheppa, amma chala happy",
    "congrats ra, party eppudu",
    "amma happy ante anni set"
  ),
  Q(
    "te",
    "DSA ekkada nundi start cheyali? 3rd year lo unna, konchem late ayyindi anipistundi. evaraina cheppandi",
    "late em kaadu. arrays, strings tho start chey, roju rendu problems chalu",
    ["oka sheet follow avvu, random ga cheyyaku. consistency ye mukhyam", "nenu kuda eeroju nunde start chesta"]
  ),
  N("te", "exam mundu roju night vasthe confidence, adi semester motham unte nenu topper ni", "aa confidence exam hall lo maayam aipothundi", "prathi semester ide anukunta", "nijam ra, okka night lo motham syllabus"),
  P(
    "te",
    "weekend plan enti?",
    ["Nidra", "Movie", "Assignments", "Intiki velthunna"],
    "nidra tappa inkem ledu",
    "intiki velle vallu lucky"
  ),
  N(
    "te",
    "night canteen lo egg dosa tintu friends tho matladatam. college lo best part ide anipistundi",
    "aa dosa kosame hostel lo unna",
    "final year lo idi baga miss avtham"
  ),
  N(
    "te",
    "eeroju first time seminar ichanu. chethulu vanikayi kani andaru bagundi annaru",
    "super ra, first time ye kashtam",
    "next time inka easy ga untundi"
  ),
  N(
    "te",
    "wifi vasthe current undadu, current unte wifi radu. rendu okesari vasthe aa roju pandaga",
    "idi maa campus kuda same",
    "mobile data ye dikku"
  ),

  // ───────────────────────── Bengali (Latin script) ─────────────────────────
  N(
    "bn",
    "aaj mess e abar sei ek dal. dal ta amader theke beshi regular class kore",
    "dal er attendance 100 percent",
    ["amader ekhane dal e dal khujte hoy", "jol tai beshi, ekdom same"]
  ),
  N(
    "bn",
    "porikkha sesh! ebar sudhu ghum ar barir khabar. maa bolche maach ranna hobe",
    "barir maach er upore kichu nei",
    "amar ticket ekhono waiting e, hingshe hocche"
  ),
  Q(
    "bn",
    "first year e achi, coding kichui pari na. sobai mone hoy onek egiye. kotha theke shuru korbo keu bolo please",
    "sobai erokom i bhabe prothome. ekta language dhoro ar roj ektu kore koro",
    ["college e jeta porache seta diyei shuru koro. chhoto chhoto problem, roj duto", "ami o aaj thekei shuru korchi"]
  ),
  N("bn", "sokal 8 tar class ar sheeter lep. ei judhhe ami protidin hari", "lep er shathe keu jitte pare na", "ami to juddho tai kori na, shoja ghumiye pori", "sheet kal e attendance emni komei jay"),
  P(
    "bn",
    "adda dewar best jayga?",
    ["Canteen", "Chhad", "Cha er dokan", "Common room"],
    "cha er dokan chara adda hoy na",
    "chhad e raat 2 to, er kono tulona nei"
  ),
  N(
    "bn",
    "final year e eshe bujhchi, je jinish gulo niye complain kortam segulo i sob theke beshi mone porbe",
    "eta pore mon kharap hoye gelo re",
    "canteen er bench ta miss korbo sob theke beshi"
  ),
  N(
    "bn",
    "aaj prothom bar nijer code ek bare cholche. biswas hocche na, abar chaliye dekhlam",
    "prothom bar er anondo alada",
    "output ta thik ache to? ekbar dekhe nish"
  ),
  N(
    "bn",
    "bondhu bollo 5 minute e aschi. ami cha kheye, biscuit kheye, arekta cha niye boshe achi",
    "5 minute mane ek ghonta",
    "ei bondhu sobar ekta kore ache"
  ),

  // ───────────────────────── Marathi (Latin script) ─────────────────────────
  N(
    "mr",
    "aaj mess madhe parat tech batatyachi bhaji. batata ani mi, aata ekach kutumb",
    "amchya ithe pan tech aahe re",
    ["gharcha poha athavto roj", "poha cha vishay kadhu nakos, radu yeil"]
  ),
  N(
    "mr",
    "KT clear zali!! tisrya attempt la. aai la sangitla, ti mhanali 'aata tari abhyas kar'",
    "abhinandan bhava, party kadhi",
    "aai cha dialogue kadhi badlat nahi"
  ),
  Q(
    "mr",
    "placement sathi tayari kashi suru karu? 3rd year la aahe, DSA ajun suru pan nahi kela. konitari sanga",
    "ajun vel aahe. arrays pasun suru kar, roj don problems purese aahet",
    ["ek sheet follow kar ani aptitude pan sobat thev. doghanchi garaj padte", "mi pan aaj pasun suru karto"]
  ),
  N("mr", "sakali 8 chya lecture la jaycha ki zopaycha, ha prashna roj padto ani uttar roj tech asta", "zop nehmi jinkte", "uttar mahit asun pan roj vichar karaycha", "hivalyat tar ha prashna ch padat nahi"),
  P(
    "mr",
    "chaha barobar kay?",
    ["Vada pav", "Bhaji", "Biscuit", "Fakt chaha"],
    "vada pav shivay dusra option ch nahi",
    "pavsat bhaji ani chaha, bas"
  ),
  N(
    "mr",
    "shevatcha varsh aahe. hi canteen, he mitra, hi tapri. ajun thode divas. vichar kela ki kasatari hota",
    "vachun man bharun aala re",
    "photo kadhun thev, nantar hech athavnar"
  ),
  N(
    "mr",
    "aaj pahilyanda stage var bollo. hat thartharat hote pan talya milalya. bhari vatla",
    "ek number! pahilyanda ch avghad asta",
    "pudhchya veli sang, aiknyasathi yeu"
  ),
  N(
    "mr",
    "mitra mhanala 5 minitat yeto. mi chaha pila, vada pav khalla ani ajun vat baghtoy",
    "5 minita mhanje ardha taas",
    "asa ek mitra pratyekakade asto"
  ),

  // ───────────────────────── More English / Hinglish mix ─────────────────────────
  N(
    "en",
    "My placement prep group has three people. One of us got placed last week and he still shows up to every session to quiz the other two. Find friends like that. #PlacementPrep",
    "that's a rare one. keep him",
    "our placed friends vanished the same evening"
  ),
  Q(
    "en",
    "Tips for a first year joining a college fest organising team? I signed up for logistics without knowing what logistics means.",
    "logistics means carrying chairs and knowing where everything is. you'll be the most useful person there",
    ["wear comfortable shoes and keep a power bank. that's 80% of it", "writing this down"],
    "you'll make more friends in that one week than in the whole first sem"
  ),
  N(
    "en",
    "Deployed my first website today. It's just my name and a button that changes the background colour. I've shown it to nine people. #BuildInPublic",
    "the colour button is a classic. welcome to the internet",
    ["show it to a tenth, i'm in", "four colours or i'm not interested"]
  ),
  N("en", "exam tomorrow. just organised my desk, sharpened pencils i don't use, and made a timetable for studying. no studying yet.", "the timetable is the studying. emotionally", "sharpening pencils is just warming up", ["next step is cleaning the whole room", "did that at 1am before my last exam"]),
  P(
    "en",
    "How do you take notes in class?",
    ["Notebook", "Tablet", "Photos of the board", "I don't"],
    "photos of the board that i never open again",
    "notebook, with the first two pages very neat and then chaos"
  ),
  N(
    "hg",
    "aaj ek company ka online test tha. camera on, mic on, tab switch mana. itni nigrani me toh main ghar pe bhi nahi rehta",
    "aur phir bhi 'network issue' aa jaata hai",
    "saans lene pe bhi warning aati hai"
  ),
  N(
    "hg",
    "exam ke baad sabse pehla kaam: wo saare tabs band karna jo ek raat pehle khole the. 47 the.",
    "47 tab aur ek bhi poora nahi padha",
    "browser ne bhi chain ki saans li hogi"
  ),
  Q(
    "hg",
    "koi suggest karo, second year me kaunsa skill seekhna sabse zyada kaam aayega? sab kuch thoda thoda try kiya hai, kisi me tik nahi paaya",
    "ek cheez 3 mahine tak pakdo, chahe jo ho. tikna hi skill hai",
    ["jo cheez banate time time ka pata na chale wahi pakdo", "ye accha test hai"],
    "git aur thoda linux seekh lo, har jagah kaam aata hai"
  ),
  N(
    "en",
    "Saw a first year carrying all six textbooks to class today. Sweet summer child. By March it will be one pen, borrowed.",
    "we were all that kid once",
    "the bag gets lighter as the cgpa does"
  ),
  N(
    "hg",
    "aaj professor ne class me meri taarif kar di. poora din accha gaya. itna hi chahiye hota hai yaar insaan ko",
    "ek line poora hafta bana deti hai",
    "kis baat pe ki batao"
  ),
  N(
    "en",
    "The stationery shop on campus sells everything except what you need the night before a submission.",
    "they run out of graph paper exactly when 200 people need it",
    "and they close at 6 like deadlines don't exist"
  ),
  N(
    "hg",
    "seniors ka farewell tha aaj. jinse 3 saal me sirf 'hello' hua tha unke liye bhi bura laga. ajeeb hai ye jagah",
    "campus sabko jod deta hai chupke se",
    "agle saal hamara number hai"
  ),
  Q(
    "en",
    "How do you stay regular with anything in college? I start strong on every plan and it dies by day 6.",
    "make it tiny. 15 minutes a day is harder to skip than 2 hours",
    ["do it with one other person. you'll bail on yourself, not on them", "trying this with my roommate from tomorrow"],
    "day 6 is when it's supposed to feel boring. that's the actual work"
  ),
  N("hg", "ye jo 'quick call?' wale message hote hain group project me, ye kabhi quick nahi hote", "quick call matlab 50 minute aur koi decision nahi", "aur end me 'chalo kal phir baat karte hain'", "main toh network issue bol ke nikal jaata hoon"),
  N(
    "en",
    "Core branch, coding job. Two years of thermodynamics and I'm writing APIs now. Not complaining, just saying life is a strange syllabus.",
    "same story, civil to backend",
    ["do you miss core at all?", "same boat here and no, the lab viva cured me"]
  ),
  N(
    "hg",
    "ghar jaane ki train kal subah hai aur packing abhi tak zero. par mann toh pichle hafte hi pahunch gaya tha",
    "packing subah 20 minute me ho jayegi, hamesha hoti hai",
    "safe journey bhai, ghar ka khana kha ke aana"
  ),
  N(
    "en",
    "End sems done. Walked out of the last paper and the sky looked better than it has in weeks. Going home tomorrow. #EndSems",
    "the walk out of the last paper is the best walk",
    "enjoy the break, you earned it"
  ),
  N(
    "hg",
    "is sem ka hisaab: 2 hackathon, 1 backlog clear, 4 naye dost, 0 gym. theek thaak raha",
    "4 naye dost sabse bada number hai isme",
    "gym agle sem, hamesha ki tarah"
  ),
];
