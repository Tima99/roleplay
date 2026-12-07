// =====================================================================
//  Every spoken line, and who says it with which voice.
//
//  Single source for the game (story, crowd, people) and for the voice
//  generator (tools/voice/build-voice.mjs), which renders each
//  (voice, text) pair to public/audio/vo/<key>.wav with Piper TTS.
//  Pure data: no imports, so Node can load it too.
// =====================================================================

/**
 * Voice profiles: Piper "en_GB-vctk-medium" speakers (VCTK corpus, CC BY 4.0).
 * p248 / p251 / p376 are Indian-English speakers in VCTK.
 */
export const VOICES = {
  ananya: { speaker: 'p248', rate: 1.0 },    // HR: Indian English, female
  you: { speaker: 'p251', rate: 1.0 },       // the player: Indian English, male
  m_in: { speaker: 'p376', rate: 1.0 },      // Indian English, male
  m_en: { speaker: 'p232', rate: 1.0 },      // English, male
  m_sc: { speaker: 'p260', rate: 1.0 },      // Scottish, male
  m_us: { speaker: 'p345', rate: 1.0 },      // American, male
  f_us: { speaker: 'p294', rate: 1.0 },      // American, female
  f_en: { speaker: 'p229', rate: 1.0 },      // English, female
  f_ca: { speaker: 'p303', rate: 1.0 },      // Canadian, female
};

/** Stable file key for a (voice, text) pair: FNV-1a of the text. */
export function lineKey(voice, text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return `${voice}-${h.toString(16).padStart(8, '0')}`;
}

// ---------------------------------------------------------------- the cast
/** People with a voice. Titles/teams are used in their introductions. */
export const CAST = {
  'Rohan Mehta': { voice: 'm_in', title: 'Backend Developer', team: 'the orders API' },
  'Arjun Rao': { voice: 'm_in', title: 'Frontend Developer', team: 'the web app' },
  'Kabir Singh': { voice: 'm_sc', title: 'DevOps Engineer', team: 'infrastructure' },
  'Daniel Brooks': { voice: 'm_en', title: 'QA Engineer', team: 'test automation' },
  'Vikram Iyer': { voice: 'm_in', title: 'Engineering Manager', team: 'the core team' },
  'Samuel Okafor': { voice: 'm_us', title: 'Data Engineer', team: 'analytics' },
  'Bhupinder Singh': { voice: 'm_in', title: 'Security', team: 'keeping everyone safe' },
  'Aditya Verma': { voice: 'm_en', title: 'Visitor', team: 'an interview today' },
  'Tarun Shah': { voice: 'm_us', title: 'Courier', team: 'deliveries' },
  'Leo Fernandes': { voice: 'm_us', title: 'Mobile Developer', team: 'the Android app' },
  'Nikhil Bose': { voice: 'm_en', title: 'Architect', team: 'system design' },
  'Harsh Patel': { voice: 'm_in', title: 'Security Engineer', team: 'app security',
    lines: ['So I told him, it works on my machine!', 'Kubernetes? For a to-do app?', 'Coffee first, then code.'] },
  'Imran Qureshi': { voice: 'm_sc', title: 'SRE', team: 'reliability',
    lines: ['Haha, classic.', 'Ship it on Friday, what could go wrong?', 'Pager went off at 3 a.m. again.'] },
  'Sameer Gupta': { voice: 'm_in', title: 'Product Manager', team: 'growth' },
  'Ravi Kumar': { voice: 'm_en', title: 'Intern', team: 'everything, apparently' },
  'Ananya Iyer': { voice: 'ananya', title: 'HR Business Partner', team: 'people and culture' },
  'Kavya Nair': { voice: 'f_en', title: 'Product Designer', team: 'the design system' },
  'Meera Joshi': { voice: 'f_ca', title: 'Senior Engineer', team: 'payments' },
  'Zoya Khan': { voice: 'f_us', title: 'Data Scientist', team: 'the ML platform',
    lines: ['Big day? The tower is right there, east side!'] },
};
export const RECEPTION_VOICE = 'm_in';
export const RECEPTION_LINE = 'Welcome to DEV LIFE Tower! Lifts are straight ahead: type your floor on the destination board and it tells you which lift to take.';

// ---------------------------------------------------------------- crowd
export const SCOLD_DESK = [
  'Excuse me! That\'s my desk. My stuff is literally right there.',
  'Umm, hello? You\'re in my seat. Can I have it back, please?',
  'That desk is taken. It\'s mine. Since 2019.',
  'Sorry, but this is my place. Please find your own desk.',
];
export const SCOLD_SOFA = [
  'That\'s my thinking spot. Do you mind?',
  'Hey, I always sit there. Can you move, please?',
];
export const CASUAL = [
  'Haha, warming my seat for me? Thanks, buddy. My turn now!',
  'Comfy, right? Okay, scoot, I have a stand-up in five minutes.',
  'Oye, seat thief! Just kidding. Can I get it back?',
];
export const CHAT_FIRST = (n) => [`Hi! I'm ${n.firstName}, ${n.title}. You're the new joiner, right? Welcome!`,
  `Oh hey, new face! ${n.firstName}. I work on ${n.team || 'the platform team'}.`];
export const CHAT_AGAIN = [
  'Have you tried the masala chai from the pantry? Dangerous. Very addictive.',
  'Deploys on Friday? Never. That\'s the first rule here.',
  'If the build fails, it\'s always the cache. Always.',
  'Lunch at one? The cafeteria has biryani on Wednesdays.',
  'Don\'t sit at Vikram\'s spot on the sofa. Trust me.',
  'Stand-up was supposed to be 15 minutes. It was 50.',
];
export const CHAT_FRIEND = [
  'There\'s my favourite new joiner! Chai later?',
  'Hey friend! Need help setting up your laptop?',
  'Ping me if you get stuck. Seriously, anytime.',
];
export const EXCUSE = ['Excuse me…', 'Can I…? Thanks.', 'Just need to get to my seat.'];

// ---------------------------------------------------------------- Milestone 1 (Ananya = A, the player = Y)
export const M1 = {
  callHello: 'Hello? Hello! Am I speaking with our new software engineer? This is Ananya Iyer from HR at DEV LIFE. Congratulations, and welcome to the family!',
  youYes: 'Yes, that\'s me! Thank you so much.',
  youWaiting: 'Hi Ananya! I was waiting for this call.',
  dayOneA: 'Super! So, today is your Day One. Very exciting! I already printed your welcome kit… and ate one of the welcome laddoos. Quality check, you understand.',
  dayOneB: 'Waiting? Arre, I should have called earlier then! Okay, today is your Day One. Your welcome kit is ready, minus one laddoo. Quality check.',
  knowWhere: 'You know where to come, na?',
  youConfirm: 'Could you confirm the address once?',
  youRemind: 'Umm… please remind me.',
  address: 'Of course. Note it down: DEV LIFE Tower, the tall glass tower on the east side of the campus. Take the lift to Floor 25, and I\'ll meet you near the lifts.',
  tellBack: 'Now tell me back once, just so I know you were listening and not watching cat videos.',
  youRight: 'DEV LIFE Tower, Floor 25.',
  you13: 'DEV LIFE Tower, Floor 13.',
  youTechPark: 'Tech Park Block B, Floor 25.',
  wrong13: 'Floor 13? We don\'t even have a 13th floor! Building management skipped it, after 12 comes 14. Try again.',
  wrongPark: 'Tech Park?! That\'s our competitor! Please don\'t go there on your first day, I\'ll get a heart attack. Try again.',
  perfect: 'Perfect! DEV LIFE Tower, Floor 25. In the lobby, type 25 on the destination board and it tells you which lift to take. Easier than our appraisal process, I promise.',
  bye: 'See you soon! And smile when you arrive, I\'m taking your ID photo. Bye-bye!',
  greet: 'There you are! Welcome to Floor 25!',
  madeIt: 'You made it! And on time also, very good, very good. Most freshers get lost and end up in the cafeteria.',
  youMorning: 'Good morning, Ananya! Nice to finally meet you.',
  youLegs: 'The lift said 25, my legs say 50.',
  sameHere: 'Same here! You look exactly like your interview video, just less nervous.',
  corporate: 'Haha! Welcome to corporate life. The lifts are the only thing here that never take leave.',
  followMe: 'Okay, first things first. Follow me to my cabin, I have something for you.',
  keepUp: ['Arre, this way! Keep up!', 'Over here! Don\'t get lost on day one.', 'This way, new joiner!'],
  excuseJi: 'Excuse me, ji!',
  cabin: 'Welcome to my cabin! Excuse the mess. The plant is fake, but the stress is real.',
  laptop: 'This is your laptop. Company property, so please, no cartoon stickers on day one. Day two is okay.',
  youPassword: 'Thank you! What\'s the password?',
  youNew: 'Wow, it\'s brand new!',
  password: 'It\'s on the sticky note on the back. Very secure, I know. IT will make you change it in five minutes.',
  newish: 'Brand new-ish. It belonged to a very careful intern. He\'s a team lead now, so it\'s a lucky laptop!',
  showDesk: 'Now come, let me show you your desk.',
  resumeDesk: 'There you are! Come, let me show you your desk.',
  taDa: 'Ta-da! Your desk. Window side, near the plants. Nobody gets this desk without my blessing.',
  onlyYours: 'This one is only yours. You can sit at other desks or on the sofas too, but those people will come back, and they can be… very territorial. Especially before their first coffee.',
  friends: 'Make some friends, they\'re more relaxed about seats. If you need anything, my cabin is right there. Welcome aboard!',
  youThanks: 'Thanks, Ananya! Happy to be here.',
  youTips: 'Any tips for the first week?',
  spirit: 'That\'s the spirit! Go, settle in.',
  tips: 'Tip one: never microwave fish in the pantry. Tip two: say yes to every chai invitation. Bye!',
  smallTalk: [
    'Settling in okay? Remember: chai at four, stand-up at ten, panic at six.',
    'If anyone troubles you about seats, just smile and move. Or bring them samosas.',
    'Your laptop working fine? If it makes a funny noise, that\'s just the fan… I think.',
    'Did you meet the team? Rohan makes the best playlists. Don\'t tell him I said that.',
  ],
};
const YOU_KEYS = ['youYes', 'youWaiting', 'youConfirm', 'youRemind', 'youRight', 'you13', 'youTechPark', 'youMorning', 'youLegs', 'youPassword', 'youNew', 'youThanks', 'youTips'];

/** Every (voice, text) pair the game can speak. */
export function allLines() {
  const out = [];
  const add = (voice, text) => out.push({ voice, text, key: lineKey(voice, text) });
  for (const [k, v] of Object.entries(M1)) {
    const voice = YOU_KEYS.includes(k) ? 'you' : 'ananya';
    for (const t of [].concat(v)) add(voice, t);
  }
  add(RECEPTION_VOICE, RECEPTION_LINE);
  const generic = [...SCOLD_DESK, ...SCOLD_SOFA, ...CASUAL, ...CHAT_AGAIN, ...CHAT_FRIEND, ...EXCUSE];
  for (const [name, c] of Object.entries(CAST)) {
    if (name === 'Ananya Iyer') continue;
    const n = { firstName: name.split(' ')[0], title: c.title, team: c.team };
    for (const t of CHAT_FIRST(n)) add(c.voice, t);
    for (const t of c.lines || []) add(c.voice, t);
  }
  for (const v of new Set(Object.values(CAST).map((c) => c.voice))) if (v !== 'ananya') for (const t of generic) add(v, t);
  const seen = new Set();
  return out.filter((l) => !seen.has(l.key) && seen.add(l.key));
}
