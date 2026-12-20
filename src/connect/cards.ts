// This edition is immutable. Both the order within each topic and the order of
// topics determine what someone answered on a given calendar date.
type Prompts = readonly (readonly [question: string, followUp: string])[]
const edition = {
  'Small joys': [
    [
      'What’s a tiny part of your day you wish I could have seen?',
      'What would you have pointed out to me first?',
    ],
    ['What’s the best thing you’ve eaten standing up?', 'Where were you, and who else was there?'],
    ['When did you last think, “I could stay here a little longer”?', 'What was happening around you?'],
    [
      'Is there a sound you love hearing from the next room?',
      'What does it tell you is going on in there?',
    ],
    ['What’s a small luxury you think is worth every penny?', 'When did you first get a taste for it?'],
    [
      'Which bit of a familiar route do you always look forward to?',
      'What should I look for next time I’m there?',
    ],
    ['What everyday thing have you gotten oddly good at?', 'Would you show me your technique?'],
    [
      'When was the last time you stopped in your tracks to look at something?',
      'Did you keep it to yourself or share it?',
    ],
    ['What do you look forward to on the way home?', 'What makes that part of your day feel good?'],
    [
      'Which five minutes of your weekend would you put on repeat?',
      'What would I see if I watched the replay?',
    ],
    [
      'What makes a place feel like your kind of place within a minute of walking in?',
      'Where was the last place that got it right?',
    ],
    ['What have you been saving for just the right occasion?', 'What would make tonight qualify?'],
    ['What song makes it almost impossible for you to sit still?', 'Where should we play it next?'],
    [
      'What’s the last thing you took a picture of just because you liked it?',
      'What would you love someone else to notice in that photo?',
    ],
  ],
  'Your story': [
    [
      'What could you happily spend hours doing when you were little?',
      'What part of that feeling do you still chase?',
    ],
    ['Who taught you a phrase that’s still in your vocabulary?', 'Can you say it the way they did?'],
    [
      'When did doing something on your own for the first time feel huge?',
      'How did you feel when you got home?',
    ],
    ['What was your favorite hiding place growing up?', 'What would you bring in there with you?'],
    [
      'Is there anything you see differently now than you did when we met?',
      'Was it one moment or a slow change?',
    ],
    ['Who made you feel interesting when you were younger?', 'What did they ask you about?'],
    [
      'What part of your hometown would surprise me most?',
      'If we had an hour there, where would we start?',
    ],
    [
      'What’s an old dream you still think about now and then?',
      'Is there a piece of it you’d want to try today?',
    ],
    [
      'Which of your past selves would be most surprised by your life now?',
      'What would they be delighted to find out?',
    ],
    [
      'What’s the first thing you remember saving up for?',
      'What did you imagine it would feel like to have it?',
    ],
    [
      'What was a completely normal dinner in your house as a kid?',
      'What detail would we have to get right to recreate it?',
    ],
    [
      'What’s something you used to be shy about that you like about yourself now?',
      'Who helped you see it differently?',
    ],
    [
      'What did you think grown-ups got to do all day?',
      'What would your younger self make you do on a free afternoon?',
    ],
    [
      'Who was the first friend you could be completely silly with?',
      'What could get the two of you laughing in seconds?',
    ],
  ],
  'Firsts for two': [
    [
      'Is there a spot we keep walking past and saying we should try?',
      'What day would be good for a first visit?',
    ],
    [
      'Which dish would you love us to try making from scratch?',
      'Who gets to pick the music while we cook?',
    ],
    [
      'If the only rule was that we both had to be beginners, what would you try?',
      'How could we try it once without buying any gear?',
    ],
    [
      'Which part of town should we explore on foot with no particular destination?',
      'What would be a good excuse to stop along the way?',
    ],
    [
      'If we each planned half a date without comparing notes, what’s your half?',
      'Which half should come first?',
    ],
    [
      'We’ve got an afternoon and a table full of art supplies. What are we making?',
      'Where would we put the finished product?',
    ],
    [
      'Which live event have you never been to but would try with me?',
      'Would we dress up or blend into the crowd?',
    ],
    [
      'If we left the house before sunrise, where would you want us to go?',
      'What should we have waiting for us afterward?',
    ],
    [
      'If our neighbors ran a school for a day, what class would you hope to find?',
      'Who might we ask to give us a lesson?',
    ],
    [
      'If we traded hobbies for an hour, what would you have me try first?',
      'What’s a detail beginners usually miss?',
    ],
    [
      'If we teamed up to surprise a friend, what would we do?',
      'What little detail would make it feel especially like them?',
    ],
    [
      'If a coin flip decided our next date, what two places would you pick?',
      'What should be heads, and what should be tails?',
    ],
    [
      'If we took a class together purely for fun, what would you sign us up for?',
      'What would make you want to go back for a second class?',
    ],
    [
      'In the next ten minutes, what could we try together for the first time?',
      'Want to give it a shot now?',
    ],
  ],
  'In your corner': [
    [
      'What’s been taking up more space in your head than I might realize?',
      'Would talking it through or a distraction feel better tonight?',
    ],
    [
      'How do you like to be greeted after a day full of people?',
      'What would make that first half hour easier?',
    ],
    [
      'When you’re nervous about something, how can I cheer you on without adding pressure?',
      'What words would you like to hear right before it starts?',
    ],
    [
      'Which decision would you love a break from making?',
      'Would you like me to pick next time or narrow down the options?',
    ],
    [
      'What helps you find the words when something is hard to say?',
      'Would a walk, a text, or some quiet make it easier?',
    ],
    ['How can I tell when you’re running low on energy?', 'What can I do when I spot it?'],
    [
      'Which part of your week would you like me to check in about?',
      'When would be a good time to ask?',
    ],
    [
      'When you’ve made a mistake, what helps you feel like yourself again?',
      'How can I make it easier to try again?',
    ],
    [
      'What’s something you’d be glad to have company for, even if I can’t help?',
      'Should I bring snacks, music, or just myself?',
    ],
    ['When do you find it hardest to say no?', 'How could I back you up next time it comes up?'],
    [
      'Which part of a busy day tends to be the hardest on you?',
      'Is there something we could set up the night before?',
    ],
    ['What makes an apology feel sincere to you?', 'What helps you trust it in the days afterward?'],
    [
      'What would make it easier to ask me for a little time to yourself?',
      'How should we find each other again afterward?',
    ],
    [
      'When you tell me about a hard day, what’s a question you’re glad to hear?',
      'Is there one you’d rather I save for later?',
    ],
  ],
  'Just for fun': [
    [
      'If we could invent an Olympic event we’d win as a pair, what would it be?',
      'Who’s doing what in the final round?',
    ],
    [
      'If we opened a museum of our relationship, what would go behind glass?',
      'What would the little plaque say?',
    ],
    [
      'Which completely trivial opinion would you defend in court?',
      'What’s your strongest piece of evidence?',
    ],
    [
      'If we were a two-person band, what would we be called?',
      'What would our first album cover look like?',
    ],
    [
      'What ordinary thing do we do that deserves a dramatic sports commentary?',
      'Can you call the last ten seconds?',
    ],
    [
      'If our texts became a book, what would be the title of this week’s chapter?',
      'Which line would make the back cover?',
    ],
    [
      'Which of us would get distracted on a treasure hunt, and by what?',
      'What would the other person find while waiting?',
    ],
    [
      'If we had a secret handshake, which of our habits would you work into it?',
      'How would we finish it?',
    ],
    [
      'We’ve gone viral for the most ridiculous reason. What happened?',
      'Who would be the first person to send us the clip?',
    ],
    ['Which two snacks best describe us as a couple?', 'Do they belong in the same bowl?'],
    [
      'What would you name a boat we had absolutely no idea how to sail?',
      'Where would we accidentally end up?',
    ],
    [
      'If we could hire someone to narrate our errands, whose voice would you pick?',
      'How would they describe our last trip to the store?',
    ],
    [
      'Which utterly useless superpower might still make our dates better?',
      'What date could it have saved?',
    ],
    [
      'What would be the hardest part of pretending to be me for a day?',
      'What’s the one thing you could absolutely nail?',
    ],
  ],
  'Thank you': [
    [
      'When did I make your day a little easier this week?',
      'What did that give you time or energy for?',
    ],
    [
      'When have you caught me doing something kind for someone else?',
      'What did you notice about their reaction?',
    ],
    ['What’s a detail I remembered that surprised you?', 'Why did that particular detail matter?'],
    [
      'Which of my everyday habits would you secretly miss if I stopped?',
      'When did you first start looking forward to it?',
    ],
    ['When did having me there make it easier to take a risk?', 'What did I do that helped the most?'],
    ['When have I made an ordinary errand more fun?', 'What would make it worth doing together again?'],
    ['Is there a way I show love that took you a while to recognize?', 'What helped you notice it?'],
    [
      'What’s a compliment from me you can still hear in my voice?',
      'When do you find yourself thinking about it?',
    ],
    [
      'What do I do for us that rarely makes it onto a to-do list?',
      'When are you most aware of that effort?',
    ],
    [
      'What’s something I introduced you to that’s now a part of your life?',
      'Who else would you want to share it with?',
    ],
    [
      'When did I make a tough situation a little less lonely?',
      'What do you remember about having me there?',
    ],
    ['What’s a way we look out for each other that makes you smile?', 'How did we get into that habit?'],
    [
      'What’s something about the way I think that you appreciate?',
      'When did seeing it my way make a difference?',
    ],
    [
      'If you left me a thank-you note today, where would you tuck it and why?',
      'When would you want me to find it?',
    ],
  ],
  'Us lately': [
    [
      'Which habit of ours is worth keeping even when life gets hectic?',
      'How did we get started with it?',
    ],
    ['When did we last lose track of time talking?', 'Where would you pick up that conversation?'],
    [
      'Is there a chore you’d happily trade me for one of mine?',
      'What would be a fair way to try it for a week?',
    ],
    [
      'What have you learned about me recently that you didn’t expect?',
      'What else are you curious about?',
    ],
    [
      'Which part of our routine could use a little more play?',
      'What’s one rule we could make up for it?',
    ],
    [
      'What would you happily take off our calendar to make room for a night together?',
      'What would you like us to leave unplanned?',
    ],
    ['What’s one thing we’ve gotten better at talking about?', 'What helped us get there?'],
    [
      'How can you tell we’ve had enough time together in a given week?',
      'What kind of time counts most for you?',
    ],
    [
      'When do you find it easiest to put your phone away around me?',
      'What would give us a little more of that?',
    ],
    [
      'What’s something we do differently that works surprisingly well for us?',
      'Where else might those differences come in handy?',
    ],
    [
      'Which conversation do we tend to start just as we’re falling asleep?',
      'When would you actually enjoy sitting down with it?',
    ],
    [
      'Can you remember a disagreement so silly it makes us laugh now?',
      'What do you understand about my side of it today?',
    ],
    [
      'Which moment from this week do you wish we’d taken a picture of?',
      'How would you frame the shot?',
    ],
    [
      'How have we surprised each other in the last few weeks?',
      'Which surprise would be fun to repeat?',
    ],
  ],
  'Good news': [
    [
      'What’s a little win you haven’t had a chance to brag about yet?',
      'Which part took more effort than people realize?',
    ],
    [
      'What’s the best message you’ve gotten lately?',
      'What was the first thing you did after reading it?',
    ],
    [
      'What have you figured out recently that used to trip you up?',
      'When did you notice it finally clicked?',
    ],
    [
      'What made you want to tell me “Guess what?” this week?',
      'Can you take me back to the moment it happened?',
    ],
    ['What’s something you’re quietly looking forward to?', 'What’s the part you keep picturing?'],
    [
      'What’s the nicest surprise you’ve had in the last few days?',
      'What had you expected to happen instead?',
    ],
    [
      'What did someone notice about you recently that made you feel proud?',
      'What would you love them to know about how you got there?',
    ],
    ['Did anything turn out better than you expected this week?', 'What helped it turn out that way?'],
    [
      'When did you last catch yourself smiling on your own?',
      'What would I have seen if I’d been there?',
    ],
    [
      'Whose good news has made you happy lately?',
      'What do you know about the road they took to get there?',
    ],
    [
      'What’s something you did recently that felt brave, even if nobody saw?',
      'What did you tell yourself right before you did it?',
    ],
    [
      'What feels easy today that would have seemed impossible a year ago?',
      'How could we mark that change together?',
    ],
    [
      'What’s a lucky break that’s still making your life a bit better?',
      'What would be different if it hadn’t happened?',
    ],
    [
      'How do you like me to react when you come to me with exciting news?',
      'What would be your perfect five-minute celebration?',
    ],
  ],
  'Looking ahead': [
    [
      'It’s a Tuesday five years from now. How are we spending the evening?',
      'Which part could we try next Tuesday?',
    ],
    ['What would you like our friends to count on us for?', 'Who would you love to invite over first?'],
    [
      'Which experience together would be worth saving up for?',
      'What would make the saving part fun too?',
    ],
    [
      'Which celebration would you like us to put our own spin on?',
      'What’s one tradition you’d keep, change, or skip?',
    ],
    [
      'What do you hope people feel when they spend time in our home?',
      'What’s one small thing that would help them feel that way?',
    ],
    [
      'What’s something you want us to get good at before our next big change?',
      'How could we practice on a much smaller scale?',
    ],
    [
      'Which of our favorite places would you like to visit again when we’re older?',
      'What would you hope is still there?',
    ],
    ['How should we stay close to people who live far away?', 'Who comes to mind as you say that?'],
    [
      'What do you hope a future version of us will thank us for starting now?',
      'What’s the smallest start that would still count?',
    ],
    [
      'If we each had a day a month to chase an interest of our own, what would you do?',
      'What would you want to tell me about over dinner?',
    ],
    [
      'What would you want our next big decision to say about what matters to us?',
      'How would we know we’d made a choice we both liked?',
    ],
    [
      'If we could buy back one hour a week, which would you pick?',
      'What would you do with the time we got back?',
    ],
    [
      'Who do you picture when you imagine us growing old together?',
      'What have you seen them do that you’d love us to try?',
    ],
    [
      'If we wrote a letter to open on our next anniversary, what would you ask us?',
      'How would you answer that question today?',
    ],
  ],
  'Close to you': [
    ['When do you feel most like I’m really listening to you?', 'What am I doing in that moment?'],
    ['How would you flirt with me if we’d just met today?', 'How would I know you were flirting?'],
    [
      'Which part of our first few dates would you love to bring back?',
      'How could we fit that into a date now?',
    ],
    [
      'What makes you feel connected to me from across a crowded room?',
      'Would you like to have a little signal just for us?',
    ],
    [
      'What’s a way you like to be shown affection when you’re tired?',
      'How can I tell when you’d rather have space?',
    ],
    [
      'What do you most enjoy hearing about when we’re apart?',
      'Would you rather get a voice note, a photo, or a call?',
    ],
    ['When did you last get butterflies around me?', 'What was the tiny thing that did it?'],
    [
      'What’s something you’d like me to ask you about that I might never think to ask?',
      'What would be a good way to start that conversation?',
    ],
    ['Which part of yourself are you still getting to know?', 'How can I give you room to explore it?'],
    [
      'What kind of compliment makes you feel especially seen?',
      'Which words are easiest for you to believe?',
    ],
    [
      'Which goodbye or hello between us do you remember most clearly?',
      'What did you want to say in that moment?',
    ],
    [
      'How could we make the first few minutes after a disagreement feel gentler?',
      'What would help you know we’re still on the same side?',
    ],
    [
      'What makes a familiar place feel romantic to you?',
      'What would you change about the lighting or the music?',
    ],
    [
      'When have you felt close to me without either of us saying a word?',
      'What do you think we were telling each other?',
    ],
  ],
} as const satisfies Record<string, Prompts>

export type Card = { topic: string; prompt: string; followUp: string }
export const topics = Object.keys(edition)

// Interleave the topics so consecutive days vary in tone.
export const cards: readonly Card[] = edition['Small joys'].flatMap((_, index) =>
  Object.entries(edition).map(([topic, prompts]) => {
    const [prompt, followUp] = prompts[index]
    return { topic, prompt, followUp }
  }),
)
