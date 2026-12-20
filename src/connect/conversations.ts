import { cards, type Card } from './cards'

// Day keys are local calendar dates. UTC arithmetic keeps the rotation independent
// of travel and daylight saving. Keep this deck fixed so past questions stay put.
// A future deck should start at a new date, leaving this one for older entries.
const deck = [
  [
    'Memories',
    'What’s a little detail you still remember from one of our first dates?',
    'What do you remember about how you felt on the way home?',
  ],
  [
    'Everyday life',
    'What part of an ordinary day feels more like home when we do it together?',
    'Which part would you miss most if we skipped it for a week?',
  ],
  [
    'Daydreams',
    'If we could wake up anywhere tomorrow, where would we have breakfast?',
    'What would you order for the table?',
  ],
  [
    'Support',
    'What’s one thing I could take off your plate this week?',
    'When would be the most helpful time for me to do it?',
  ],
  ['Just for fun', 'Which of our inside jokes deserves its own movie scene?', 'Who should play us?'],
  [
    'Appreciation',
    'What did I do recently that made you feel understood?',
    'What helped you know I understood?',
  ],
  [
    'Looking ahead',
    'What tradition would you love for us to start this year?',
    'When should we try it for the first time?',
  ],
  [
    'Memories',
    'Which photo of us has the best story just outside the frame?',
    'What happened right after the picture was taken?',
  ],
  [
    'Everyday life',
    'When do you most enjoy being quiet together?',
    'What makes that silence feel comfortable?',
  ],
  [
    'Daydreams',
    'What would our perfect rainy Sunday look like?',
    'Which part could we do on a sunny day too?',
  ],
  [
    'Support',
    'How can I tell when you’d like advice and when you’d like a hug?',
    'What would you like me to ask if I’m unsure?',
  ],
  [
    'Just for fun',
    'If we ran a tiny restaurant, what would be our signature dish?',
    'What story would we print on the menu?',
  ],
  [
    'Appreciation',
    'What’s something you’ve learned from watching me do it?',
    'What’s something you’d like to teach me in return?',
  ],
  [
    'Looking ahead',
    'What’s a skill you’d like us to learn together, even if we’re terrible at first?',
    'What would our first lesson look like?',
  ],
  [
    'Memories',
    'When did you first catch yourself thinking of us as a team?',
    'What did each of us bring to that moment?',
  ],
  [
    'Everyday life',
    'What’s one small ritual you miss when we’re apart?',
    'Is there a way to keep a little of it going at a distance?',
  ],
  [
    'Daydreams',
    'If we could spend a month in another city, what would we do on our first day?',
    'What would you want to be a regular at by the last day?',
  ],
  [
    'Support',
    'What’s a goal you’d love me to ask you about more often?',
    'What would feel like a good next step?',
  ],
  [
    'Just for fun',
    'What song belongs in the opening credits of our love story?',
    'What’s happening on screen as the song starts?',
  ],
  [
    'Appreciation',
    'What’s a quirk of mine that’s grown on you?',
    'Do you remember the first time you noticed it?',
  ],
  [
    'Looking ahead',
    'What do you hope we’re still laughing about in ten years?',
    'How would you tell that story to someone who wasn’t there?',
  ],
  [
    'Memories',
    'Which of our plans went wonderfully wrong?',
    'What part would you actually do the same way again?',
  ],
  [
    'Everyday life',
    'What’s a small way we could make coming home to each other sweeter?',
    'What’s a welcome you remember especially fondly?',
  ],
  [
    'Daydreams',
    'If we had a whole afternoon and just ten dollars, what date would you plan?',
    'What’s the one thing you’d spend the money on?',
  ],
  [
    'Support',
    'What helps you feel close to me again after a tough conversation?',
    'How do you know when you’re ready to reconnect?',
  ],
  [
    'Just for fun',
    'What would we put in a time capsule to capture this chapter of our lives?',
    'What would be hard to explain to our future selves?',
  ],
  [
    'Appreciation',
    'What do you see in me that I sometimes forget about myself?',
    'When did you see that in me most clearly?',
  ],
  [
    'Looking ahead',
    'What’s a small milestone you want us to make a big deal of?',
    'What would count as making a big deal of it?',
  ],
  [
    'Memories',
    'Which meal together would you relive just for the conversation?',
    'What were you talking about when the food arrived?',
  ],
  [
    'Everyday life',
    'What’s a favorite part of your own routine you’d like to share with me?',
    'What would make it a good first time for me?',
  ],
  [
    'Daydreams',
    'If we designed a room just for the two of us, what would be in it?',
    'What would we leave outside the door?',
  ],
  [
    'Support',
    'When you’re having a hard day, what words help you feel less alone?',
    'Would you like to hear them in person or in a message?',
  ],
  [
    'Just for fun',
    'If you could surprise me with a mystery date tonight, what should I wear?',
    'What would you tell me to bring along?',
  ],
  [
    'Appreciation',
    'When have you felt especially proud of us as a team?',
    'What did we each do to make that possible?',
  ],
  [
    'Looking ahead',
    'What’s one place from your childhood you’d like to show me, and why?',
    'What should I know about you before we go there?',
  ],
  [
    'Memories',
    'What smell or sound brings you right back to a moment we shared?',
    'What else do you remember about that day?',
  ],
  [
    'Everyday life',
    'What do you wish we made more time to talk about over dinner?',
    'Which question could we start with tonight?',
  ],
  [
    'Daydreams',
    'What would we spend our days doing if we retired tomorrow?',
    'What part of that day could we borrow now?',
  ],
  [
    'Support',
    'What’s one way we could make more room for each other’s alone time?',
    'What would you enjoy doing with an hour to yourself?',
  ],
  [
    'Just for fun',
    'If our pets or plants could talk, what would they say about us?',
    'What’s a habit they’d catch us doing every day?',
  ],
  [
    'Appreciation',
    'What part of yourself do you feel most free to show when we’re together?',
    'What makes that part of you feel welcome?',
  ],
  [
    'Looking ahead',
    'What’s something about us right now that you hope never changes?',
    'How could we look after it as our lives change?',
  ],
] as const

const secondEdition = '2026-12-21'
export type Version = 1 | 2
const editionOn = (day: string) => (day < secondEdition ? 1 : 2)

export function questionFor(day: string, version: Version = editionOn(day)): Card {
  const index = (Date.parse(day) - (version === 1 ? 0 : Date.parse(secondEdition))) / 86_400_000
  const length = version === 1 ? deck.length : cards.length
  const position = ((index % length) + length) % length
  if (version === 2) return cards[position]
  const [topic, prompt, followUp] = deck[position]
  return { topic, prompt, followUp }
}

type Answer = { space: string; day: string; author: 0 | 1; text: string; promptVersion?: 2 }
export type Pair = [string, string]
export type Versions = [Version, Version]

export function conversations(entries: readonly Answer[], today: string, viewer: 0 | 1) {
  const replies = new Map<string, { answers: Pair; versions: Versions }>()
  for (const entry of entries) {
    if (entry.space !== 'connect' || entry.day > today) continue
    const pair = replies.get(entry.day) ?? { answers: ['', ''], versions: [1, 1] }
    pair.answers[entry.author] = entry.text
    // Older clients never sent an edition, even for dates after the cutover.
    pair.versions[entry.author] = entry.promptVersion ?? 1
    replies.set(entry.day, pair)
  }
  const current = replies.get(today)
  const own = current?.answers[viewer]
  const other = viewer === 0 ? 1 : 0
  const partner = current?.answers[other]
  const version = current ? current.versions[own ? viewer : other] : editionOn(today)
  return {
    version,
    own,
    partnerReady: !!partner,
    together: own && partner ? current?.answers : undefined,
    mixed:
      own && partner && current?.versions[0] !== current?.versions[1] ? current?.versions : undefined,
    history: [...replies]
      .filter(([day, { answers }]) => day < today && answers[0] && answers[1])
      .sort(([a], [b]) => b.localeCompare(a)),
  }
}
