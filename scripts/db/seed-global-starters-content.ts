/**
 * Starter prompts for the worldwide feed, posted by seed-global-starters.ts.
 *
 * Rules for this file:
 * - Every item is a question or a poll that a student anywhere can answer.
 * - No made-up experiences ("today my roommate..."), names, numbers or results.
 * - `country` picks a persona from that country for a local prompt. Leave it out
 *   for prompts that work everywhere.
 * - Append new prompts at the end: ids are numbered by position.
 */

export interface StarterPrompt {
  body: string;
  /** Two to four options make it a poll. */
  options?: readonly string[];
  /** ISO alpha-2 code of the persona's college. */
  country?: string;
}

export const STARTER_PROMPTS: readonly StarterPrompt[] = [
  { body: "What is the cheapest good meal on or near your campus, and what does it cost? Add your country." },
  { body: "When do you actually study?", options: ["Early morning", "Afternoon", "After dinner", "After midnight"] },
  { body: "What tradition does your college have that sounds strange to everyone else?" },
  {
    body: "Settle it: whose jollof is better?",
    options: ["Nigeria", "Ghana", "Senegal", "Whoever is cooking"],
    country: "NG",
  },
  { body: "If an exchange student landed on your campus tomorrow, where would you take them first?" },
  {
    body: "How long is your trip to campus?",
    options: ["I live on campus", "Under 20 minutes", "20 to 60 minutes", "Over an hour"],
  },
  { body: "What is one word or phrase only students at your college would understand?" },
  { body: "What gets you through exam week?", options: ["Coffee", "Tea", "Energy drinks", "Pure panic"] },
  { body: "What do you call the place you eat on campus: canteen, mess, cafeteria, refectory? Add your country." },
  { body: "Which free course or channel explained something better than your lecturer did?" },
  {
    body: "How do group projects usually go?",
    options: [
      "Everyone does their part",
      "One person does it all",
      "It all happens the night before",
      "We do not talk about it",
    ],
  },
  { body: "What is the correct meal deal order?", country: "GB" },
  { body: "What should a first year stop worrying about?" },
  { body: "Does your college take attendance?", options: ["Every class", "Some classes", "Never"] },
  { body: "What is the best merienda near your campus for under 50 pesos?", country: "PH" },
  { body: "What does a normal exam week look like where you study? Say which country you are in." },
  { body: "How do you take notes?", options: ["Paper", "Laptop", "Tablet", "Photos of the board"] },
  { body: "What is your college's best unofficial nickname?" },
  {
    body: "Is your degree in the subject you wanted?",
    options: ["Yes", "Close enough", "No, and I regret it", "No, and I am glad"],
  },
  { body: "Which canteen stall on your campus has the longest queue, and is it worth it?", country: "SG" },
  { body: "What do you do on campus with a three hour gap between classes?" },
  { body: "8 am lecture. Honest answer.", options: ["I go", "I go and sleep there", "I stay in bed"] },
  { body: "What is the one thing your dining hall gets right?", country: "US" },
  { body: "How many weeks is your summer break? Add your country." },
  {
    body: "What language are your lectures in?",
    options: ["English", "My first language", "A mix", "Depends on the lecturer"],
  },
  { body: "How do you get to campus when it is minus 20 outside?", country: "CA" },
  { body: "What is the best study spot on your campus that first years do not know about?" },
  { body: "Chai from the dhaba or the canteen?", options: ["Dhaba", "Canteen", "Made in the hostel"], country: "PK" },
  { body: "What song is playing at every party on your campus right now?" },
  { body: "Do you work while you study?", options: ["Part time", "Full time", "Only in the breaks", "No"] },
  { body: "What is the best thing you can get at your campus cafe for under 10 dollars?", country: "AU" },
  { body: "What do people in your country call the final year of a degree?" },
  { body: "Open-book or closed-book exams?", options: ["Open-book", "Closed-book", "Take-home, please"] },
  { body: "How do you find a room or a housemate in your city? What should people watch out for?" },
  {
    body: "Where do you live during term?",
    options: ["On campus", "Shared flat or house", "With family", "On my own"],
  },
  { body: "How does your college run club sign-ups: a fair, booths, group chats, something else?" },
  {
    body: "Would you study abroad for a semester?",
    options: ["Already did", "Applied", "I want to", "Not for me"],
  },
  { body: "What is one rule at your college that nobody follows?" },
  {
    body: "Which sport is biggest on your campus?",
    options: ["Football", "Basketball", "Cricket", "Something else"],
  },
  { body: "What would you tell someone choosing between your college and another one?" },
];
