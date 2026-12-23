import contributors from "./museum-contributors.json";
import type { Exchange, Line } from "./museum-remarks";

/** The first thing someone says to you, and what they open with in turn when you come back: always two or more. */
export interface Greetings {
  hello: Line;
  again: Line[];
}

export interface VisitorLines extends Greetings {
  /** About their music at home. `leadsTo` is the exhibit it brings you to. */
  setups: (Exchange & { leadsTo: string })[];
  /** The exhibits they recommend first, by id. */
  picks: ({ exhibit: string } & Line)[];
}

/** What each visitor says about everything but the exhibit in front of them, by cast id. */
export const VISITORS: Record<string, VisitorLines> = {
  charlie: {
    hello: { clip: "wave", says: "Hello, I'm Charlie. I have forty minutes, a list and comfortable shoes. So far, it's going to plan." },
    again: [
      { clip: "talk_happy", says: "You again! I'd planned to bump into you around now." },
      { clip: "nod", says: "Right on time. I'm four minutes ahead of my list, so we can talk." },
      { clip: "laugh", says: "Hello again. I've added 'chat with a stranger' to the list so I can tick it off." },
    ],
    setups: [
      {
        leadsTo: "autoplay",
        clip: "talk",
        says: "At six the blinds go down, the lamps go on and the jazz starts. I've automated relaxing. Do you automate things?",
        answers: [
          { text: "Everything I can", clip: "talk_happy", says: "Finally, someone who understands. My next project is getting the music to outlast the dinner." },
          { text: "I just press play", clip: "laugh", says: "By hand? Every day? I admire that. I could write you something for it." },
        ],
      },
      {
        leadsTo: "smart-playlists",
        clip: "think",
        says: "I had an automation for when guests leave: the lights blink and a slow song plays. They took the hint. Too much?",
        answers: [
          { text: "No, it's brilliant", clip: "nod", says: "Thank you. Now I only need a playlist of polite goodbyes that keeps itself up to date." },
          { text: "A bit much, yes", clip: "shrug", says: "That's what my guests said. From the driveway." },
        ],
      },
    ],
    picks: [
      { exhibit: "smart-playlists", clip: "present", says: "Go and see the Smart Playlists. You set the rules once and never touch it again. I nearly applauded." },
      { exhibit: "setup-wizard", clip: "talk_happy", says: "Have you seen the Welcome Wizard? One step at a time, with a recap at the end. I do love a recap." },
      { exhibit: "statistics", clip: "talk", says: "Your Year in Music, in the winter wing. Charts, top lists and a heatmap. I'd have come for the heatmap alone." },
    ],
  },
  mika: {
    hello: { clip: "wave", says: "Hi, I'm Mika. I have nine speakers from five brands at home. It started with one. It always does." },
    again: [
      { clip: "laugh", says: "Hey, you're back! I've been here so long I could have bought a tenth speaker." },
      { clip: "talk_happy", says: "Hello again. I was just counting speakers. In here, for a change." },
      { clip: "talk_relaxed", says: "Oh good, a familiar face. Ask me about anything with a power cable." },
    ],
    setups: [
      {
        leadsTo: "sendspin-bridges",
        clip: "talk",
        says: "Nine speakers, five brands. For years, walking down my hallway was like hearing a round. How many do you have?",
        answers: [
          { text: "One or two", clip: "nod", says: "That's how it starts. Then there's a sale, and then you have one in the shed." },
          { text: "I've lost count", clip: "laugh", says: "Then we should start a club. There's a piece here that's practically our clubhouse." },
        ],
      },
      {
        leadsTo: "player-merging",
        clip: "laugh",
        says: "I name my speakers after the rooms they're in. Then I move them. The bathroom is in the kitchen now. Do yours have names?",
        answers: [
          { text: "Yes, sensible ones", clip: "nod", says: "I'll come to you for advice, then. Mine need a map." },
          { text: "They have no names", clip: "think", says: "Mysterious. There's a painting here about speakers with too many names. You'd make a good pair." },
        ],
      },
    ],
    picks: [
      { exhibit: "sendspin-bridges", clip: "present", says: "You have to see Sendspin Bridges, in the middle of the spring hall. Different brands in one group. I got a bit emotional." },
      { exhibit: "multichannel-players", clip: "talk", says: "Have a look at the two tall towers in the winter wing. A whole stereo pair, and it counts as one. That helps my numbers." },
      { exhibit: "player-merging", clip: "talk_happy", says: "One Speaker, One Player, at the start of the spring hall. My player list used to be longer than this room." },
    ],
  },
  noa: {
    hello: { clip: "wave", says: "Hi, I'm Noa. The kids are at their grandparents today, so I'm listening to nothing at all. It's lovely." },
    again: [
      { clip: "talk_relaxed", says: "Oh, hello again. Still no kids. I keep checking behind the benches out of habit." },
      { clip: "laugh", says: "You're back! Sorry, I was humming the dinosaur song again. It never leaves." },
      { clip: "talk_happy", says: "Hello, you. I've had a whole hour of finishing my own sentences." },
    ],
    setups: [
      {
        leadsTo: "household-sharing",
        clip: "laugh",
        says: "At home the kids own the queue. We've had the dinosaur song since Tuesday. Who's in charge of the music at yours?",
        answers: [
          { text: "I am, mostly", clip: "talk_relaxed", says: "What's that like? No, don't tell me. I have a few more years to go." },
          { text: "Whoever is loudest", clip: "nod", says: "Then you know my kitchen. There's a painting here about everyone having their own music. I had to sit down for a bit." },
        ],
      },
      {
        leadsTo: "music-quiz",
        clip: "talk",
        says: "I tried to play the kids the music of my youth. They asked if it was from the olden days. Has that happened to you?",
        answers: [
          { text: "Yes, and it hurt", clip: "nod", says: "Doesn't it. I'm planning my revenge, and it involves a quiz." },
          { text: "I'm the one who asks", clip: "laugh", says: "Then one day it will be your turn. I'll be waiting, with cake." },
        ],
      },
    ],
    picks: [
      { exhibit: "household-sharing", clip: "present", says: "Go to the big one behind the rope, in the winter wing. Everybody gets their own favourites. Even parents, apparently." },
      { exhibit: "music-quiz", clip: "talk_happy", says: "The Music Quiz, at the end of the autumn room. Everyone plays on their own phone, so nobody fights over the buzzer." },
      { exhibit: "karaoke-lyrics", clip: "laugh", says: "See the karaoke one, in the spring hall. My kids would never leave. I haven't told them it exists." },
    ],
  },
  kim: {
    hello: { clip: "wave", says: "Hi, I'm Kim. I have forty thousand songs on a server under the stairs. I've listened to at least half." },
    again: [
      { clip: "nod", says: "Hello again. I've been thinking about my folder names. As one does." },
      { clip: "talk_happy", says: "Ah, there you are! Have you seen Ari? I promised it would only take an hour." },
      { clip: "laugh", says: "Back already? I'm still at the same speed: one exhibit, one deep thought, one snack." },
    ],
    setups: [
      {
        leadsTo: "sonic-similarity-search",
        clip: "talk",
        says: "Forty thousand FLAC files, on a server at home, each with the right year and cover. How do you keep your music?",
        answers: [
          { text: "Neatly, like you", clip: "talk_happy", says: "I knew it. You have the look of someone who fixes a capital letter at midnight." },
          { text: "I just stream it", clip: "nod", says: "Very sensible. Less dusting. I'd miss the fan noise, though." },
        ],
      },
      {
        leadsTo: "smart-playlists",
        clip: "think",
        says: "The hard part isn't finding the music. It's remembering that I own it. Do you ever forget an album completely?",
        answers: [
          { text: "Then find it years later", clip: "talk_happy", says: "Isn't that the best feeling? Free music, from your past self." },
          { text: "No, I only have a few", clip: "nod", says: "And I bet you know every note of them. Maybe you're the one doing it right." },
        ],
      },
    ],
    picks: [
      { exhibit: "sonic-similarity-search", clip: "present", says: "Search by How Music Sounds, in the summer gallery. It works on your own files. Mine have waited years for that." },
      { exhibit: "genres-explorer", clip: "think", says: "Explore by Genre, in the spring hall. You can merge the doubles. I looked at that part for a long time." },
      { exhibit: "artist-album-pages", clip: "talk", says: "The artist and album pages, in the winter wing. Lyrics, other versions, audio quality, all in rows. Rows!" },
    ],
  },
  billie: {
    hello: { clip: "wave", says: "Hello dear, I'm Billie. I only listen to the radio. Someone else picks the songs, and I do the crossword." },
    again: [
      { clip: "talk_happy", says: "Hello again! You sound like the ten o'clock host. That's a compliment." },
      { clip: "talk_relaxed", says: "There you are. I've found a bench, and I've got half the crossword done." },
      { clip: "nod", says: "Oh, it's you. Good timing. I need seven letters for 'plays all day'." },
    ],
    setups: [
      {
        leadsTo: "new-sources-speakers",
        clip: "talk_relaxed",
        says: "The radio goes on at breakfast and off at bedtime. The same station for years. Do you have a station?",
        answers: [
          { text: "Yes, a loyal listener", clip: "talk_happy", says: "Good. A station is like a baker. You don't change it for no reason." },
          { text: "I skip too much for radio", clip: "laugh", says: "You should try not skipping. Sometimes the third song you don't like turns out to be the one." },
        ],
      },
      {
        leadsTo: "ai-radio-dj",
        clip: "think",
        says: "I have a small speaker in every room now, all on the same station. I never miss the weather. Do you follow the news?",
        answers: [
          { text: "Every hour", clip: "nod", says: "Same here. There's a booth in the autumn room with weather and news cards. I went round it twice." },
          { text: "I'm on a break from it", clip: "talk_relaxed", says: "Very healthy. Just the songs, then, and perhaps the weather. You do need the weather." },
        ],
      },
    ],
    picks: [
      { exhibit: "ai-radio-dj", clip: "present", says: "The radio booth in the autumn room, dear. The ON AIR sign and everything. I straightened my jumper before I went in." },
      { exhibit: "new-sources-speakers", clip: "talk", says: "The Wall of Sources, in the spring hall. There's Austrian radio on it. I don't speak German, but I do like a new voice." },
      { exhibit: "shortcuts", clip: "talk_happy", says: "The Pinned Shortcuts, in the summer gallery. You can pin a radio station. One click and there's your host." },
    ],
  },
  ira: {
    hello: { clip: "wave", says: "Oh, hi. Ira. Sorry, headphones. I do most of my listening after midnight, when the album has nobody to compete with." },
    again: [
      { clip: "nod", says: "Hey again. I've paused it for you. That's quite an honour." },
      { clip: "talk_relaxed", says: "Hi. Last song of the album, so your timing is excellent." },
      { clip: "laugh", says: "Oh, you've come back. Have I been singing out loud? Be honest. No, don't be." },
    ],
    setups: [
      {
        leadsTo: "artist-album-pages",
        clip: "talk_relaxed",
        says: "I live in a small flat with thin walls, so it's albums, headphones and one lamp. Are you a night listener?",
        answers: [
          { text: "Yes, nights are best", clip: "nod", says: "They are. No doorbell, no kettle, just side one and then side two." },
          { text: "No, mornings", clip: "laugh", says: "So we'd pass each other on the stairs. You with the coffee, me with the last chorus." },
        ],
      },
      {
        leadsTo: "smart-fades-beat-matching",
        clip: "think",
        says: "I listen to albums from start to finish. If a song is skipped, I start again. Is that strange?",
        answers: [
          { text: "No, that's respect", clip: "nod", says: "Thank you. I'm going to repeat that to my friends, word for word." },
          { text: "A little strange", clip: "laugh", says: "Fair. There are two turntables here that made me wonder if a mix is so bad after all." },
        ],
      },
    ],
    picks: [
      { exhibit: "milkdrop-visualizer", clip: "present", says: "The Milkdrop Visualizer, in the autumn room. Imagine that at one in the morning, with headphones on. I have." },
      { exhibit: "smart-fades-beat-matching", clip: "talk", says: "The two turntables in the summer gallery. Walk between them slowly. I don't usually like it when songs touch, but still." },
      { exhibit: "artist-album-pages", clip: "talk_relaxed", says: "The new album pages, in the winter wing. A wide picture and all the details. Proper sleeve notes, almost." },
    ],
  },
  sasha: {
    hello: { clip: "wave", says: "Hi! I'm Sasha. I share a house with four people, one kitchen speaker and zero agreement about music." },
    again: [
      { clip: "talk_happy", says: "Hey, it's you! My housemates have just sent me nine songs and a shopping list." },
      { clip: "laugh", says: "Hi again! I've been here for ages. It's quiet, and nobody has touched my cereal." },
      { clip: "wave", says: "Oh hey! I was about to send a photo of this place to the house chat. Without flash, obviously." },
    ],
    setups: [
      {
        leadsTo: "party-mode-dashboard",
        clip: "laugh",
        says: "Five people, one kitchen speaker. Whoever cooks picks the music, so now everyone wants to cook. Would that work at yours?",
        answers: [
          { text: "I'd cook every night", clip: "talk_happy", says: "That's how we got pasta six days in a row. Great songs, though." },
          { text: "I'd order in", clip: "nod", says: "Then the delivery person picks. Honestly, that might be the best week we've had." },
        ],
      },
      {
        leadsTo: "household-sharing",
        clip: "talk",
        says: "We all used one music account. My recommendations were whale sounds and techno. Have you ever shared an account?",
        answers: [
          { text: "Yes, never again", clip: "nod", says: "You're among friends. I did get quite fond of the whales, though." },
          { text: "No, I keep mine safe", clip: "think", says: "Wise. There's a big painting about exactly that. I sent it to the house chat without a word." },
        ],
      },
    ],
    picks: [
      { exhibit: "party-mode-dashboard", clip: "present", says: "The Party Mode Jukebox, in the spring hall! Everyone adds songs from their phone. That would end the war in our kitchen." },
      { exhibit: "sendspin-visualizer-hue-sync", clip: "talk_happy", says: "Go and stand in the lights, in the summer gallery. They follow the beat. I may have danced a bit." },
      { exhibit: "statistics", clip: "laugh", says: "Your Year in Music, in the winter wing. Everyone has their own page, so we'd finally know who plays the whales." },
    ],
  },
  toni: {
    hello: { clip: "nod", says: "Good day. Toni. I sold hi-fi for thirty-five years, and now I finally have time to listen to it." },
    again: [
      { clip: "talk_relaxed", says: "Ah, good day again. I've been listening to the room. Very decent echo." },
      { clip: "talk_happy", says: "You came back! In the shop we'd have offered you a coffee by now." },
      { clip: "nod", says: "Hello again. No, I'm not selling anything. It takes some getting used to." },
    ],
    setups: [
      {
        leadsTo: "sendspin-line-in",
        clip: "talk",
        says: "One turntable, two big speakers and a chair at just the right distance. I measured it. Do you play records?",
        answers: [
          { text: "Yes, I love the ritual", clip: "talk_happy", says: "The sleeve, the brush, the needle. You're my kind of customer." },
          { text: "No, too much work", clip: "laugh", says: "I heard that every day for twenty years. There's a little house in the winter wing that may change your mind." },
        ],
      },
      {
        leadsTo: "multichannel-players",
        clip: "think",
        says: "My grandchildren say their little speaker is as good as my big ones. I nodded and turned mine up. What would you have done?",
        answers: [
          { text: "Exactly the same", clip: "laugh", says: "They heard the double bass, and then they went very quiet. A good afternoon." },
          { text: "Listened to theirs", clip: "nod", says: "I did, later on. It was better than I'd hoped. Please don't tell them." },
        ],
      },
    ],
    picks: [
      { exhibit: "sendspin-line-in", clip: "present", says: "The record player in the dolls' house, in the winter wing. One record, heard in every room. I'd have sold a hundred." },
      { exhibit: "multichannel-players", clip: "talk", says: "The pair of towers in the winter wing. Left, right and a subwoofer. Someone here understands furniture." },
      { exhibit: "player-bar", clip: "nod", says: "The New Player Bar, in the autumn room. Three clear controls. That's how a good amplifier should be, too." },
    ],
  },
  ari: {
    hello: { clip: "shrug", says: "Hi, I'm Ari. Kim said we were going for lunch. That was an hour ago, and this is a museum about software." },
    again: [
      { clip: "talk_relaxed", says: "Hello again. Still no lunch. But I've read every label in here, so make of that what you will." },
      { clip: "laugh", says: "Oh, you. Don't tell Kim, but I'm having quite a nice time." },
      { clip: "think", says: "You're back. Good. Explain to me why I've just spent ten minutes looking at a menu bar." },
    ],
    setups: [
      {
        leadsTo: "setup-wizard",
        clip: "shrug",
        says: "I have one speaker. It plays music when I ask. Kim says that's a cry for help. What do you think?",
        answers: [
          { text: "One is enough", clip: "talk_happy", says: "Thank you! I'd like you to say that again when Kim is standing here." },
          { text: "Kim has a point", clip: "laugh", says: "Oh no, there are two of you. Fine. If I ever start, it'll be with the painting that has the word welcome on it." },
        ],
      },
      {
        leadsTo: "smart-shuffle",
        clip: "think",
        says: "I asked Kim for a simple playlist once. I got a spreadsheet. Do your friends do that too?",
        answers: [
          { text: "I am that friend", clip: "laugh", says: "Then be gentle with us. We only wanted something for the washing-up." },
          { text: "Mine just hum", clip: "nod", says: "That sounds wonderful. Can I borrow them for a weekend?" },
        ],
      },
    ],
    picks: [
      { exhibit: "smart-shuffle", clip: "present", says: "All right, the shuffle machine in the autumn room is good. There's a conveyor belt. I'm not made of stone." },
      { exhibit: "setup-wizard", clip: "talk", says: "The Welcome Wizard, in the winter wing. It asks what you want before it does anything. More of that, please." },
      { exhibit: "autoplay", clip: "shrug", says: "Endless Autoplay, in the autumn room. The music just carries on, and nobody has to explain anything to me." },
    ],
  },
  andy: {
    hello: { clip: "wave", says: "Hey, I'm Andy! I throw the parties on our street. If you've ever heard bass through a wall, hello, that was me." },
    again: [
      { clip: "talk_happy", says: "There you are! The museum is much better with company. Most things are." },
      { clip: "laugh", says: "Hey again! I've asked about renting this place for a birthday. The guard is thinking about it." },
      { clip: "wave", says: "Welcome back! I'm only here for ideas, and I've run out of phone to write them on." },
    ],
    setups: [
      {
        leadsTo: "karaoke-lyrics",
        clip: "talk_happy",
        says: "Speakers in the kitchen, the garden and the hallway, because the best chats are always in the hallway. Are you a host or a guest?",
        answers: [
          { text: "A guest who does dishes", clip: "clap", says: "The best kind there is! You're invited to everything, starting now." },
          { text: "A host, always", clip: "nod", says: "Then you know: ice, spare chairs, and a plan for when somebody finds the microphone." },
        ],
      },
      {
        leadsTo: "sendspin-visualizer-hue-sync",
        clip: "talk",
        says: "I invite the neighbours, so nobody can complain about the noise. It's worked for three summers. Do you know your neighbours?",
        answers: [
          { text: "Yes, they're great", clip: "talk_happy", says: "Then you've got a guest list. All you need now is a song and a few lights that can keep up." },
          { text: "Only by their music", clip: "laugh", says: "That's a start! Knock when it's a good song. That's how I met half my friends." },
        ],
      },
    ],
    picks: [
      { exhibit: "party-mode-dashboard", clip: "clap", says: "The Party Mode Jukebox, end wall of the spring hall! Your guests line up the songs, and you finally get to dance." },
      { exhibit: "karaoke-lyrics", clip: "talk_happy", says: "Karaoke Mode, right by the jukebox in the spring hall. The words are huge. No excuses, no mercy." },
      { exhibit: "sendspin-visualizer-hue-sync", clip: "present", says: "The dancing lights, in the middle of the summer gallery. Stand inside for one whole song. You'll thank me." },
    ],
  },
  lou: {
    hello: { clip: "wave", says: "Hello, I'm Lou. I'm nine chapters into a mystery, so if I gasp, it isn't you. It's the butler." },
    again: [
      { clip: "talk_relaxed", says: "Hi again. Chapter fourteen. It wasn't the butler, and now I trust nobody." },
      { clip: "talk_happy", says: "Oh, hello! You're a good reason to pause. There was a lot of fog and a creaking door." },
      { clip: "laugh", says: "You again! Sorry if I look worried. Someone in my ear has just found a second key." },
    ],
    setups: [
      {
        leadsTo: "autoplay",
        clip: "talk",
        says: "Audiobooks in the kitchen, podcasts in the bath, music only when I'm sad or baking. What do you listen to while cooking?",
        answers: [
          { text: "Music, very loud", clip: "laugh", says: "And do you hear the timer? I once burnt a cake over a plot twist, so I'm not one to talk." },
          { text: "A good story", clip: "talk_happy", says: "Then you know the trouble when a book ends and your hands are covered in flour." },
        ],
      },
      {
        leadsTo: "shortcuts",
        clip: "think",
        says: "I'm always in the middle of four books. One for each room, so the ghosts stay out of the bedroom. Do you mix yours?",
        answers: [
          { text: "One book at a time", clip: "nod", says: "So calm. I'd like to be you for a week." },
          { text: "All of them at once", clip: "laugh", says: "Then we both need a place to keep them within reach. I saw a painting about that." },
        ],
      },
    ],
    picks: [
      { exhibit: "autoplay", clip: "present", says: "Endless Autoplay, in the autumn room. When a book ends, it looks for the next one. I read that label three times." },
      { exhibit: "shortcuts", clip: "talk_relaxed", says: "Pinned Shortcuts, in the summer gallery. You can pin audiobooks, so the mystery is one click away. So is the butler." },
      { exhibit: "discover-page", clip: "talk", says: "Your Personal Discover Page, first thing in the summer gallery. New finds up front. I do like a good opening page." },
    ],
  },
};

export const GUARD: Greetings & { where: Line; favourite: { exhibit: string } & Line; chats: Exchange[] } = {
  hello: { clip: "talk", says: "No flash, please! Hello, I'm Frankie. If it hangs, stands or glows, I keep an eye on it." },
  again: [
    { clip: "nod", says: "Hello again. All quiet. The paintings haven't moved, and I would know." },
    { clip: "talk_happy", says: "Back again? Good. Still no flash, please, but you knew that." },
    { clip: "laugh", says: "There you are. I was just telling the bust in the hall about you. A good listener." },
  ],
  where: { clip: "present", says: "I've walked every metre of this place, most of it twice today. What are you looking for?" },
  favourite: {
    exhibit: "sendspin-line-in",
    clip: "talk_happy",
    says: "The little house with the record player, in the winter wing. I check every room on my round. Nobody has moved in yet.",
  },
  chats: [
    {
      clip: "talk_relaxed",
      says: "It's a quiet job. The hardest part is not tapping my foot. Have you caught anyone touching the art?",
      answers: [
        { text: "No, all good people", clip: "nod", says: "That's what I like to hear. I'll put it in my report. It's a short report." },
        { text: "Only with their eyes", clip: "laugh", says: "Eyes are allowed. That's more or less the whole idea of the place." },
      ],
    },
    {
      clip: "think",
      says: "People ask me how to get out more than anything else. I try not to take it personally. Are you enjoying it so far?",
      answers: [
        { text: "Very much", clip: "talk_happy", says: "Good. Then I've done my job, and so has everybody who made all this." },
        { text: "My feet have opinions", clip: "nod", says: "Mine too, by this time of day. There's a bench or two in every wing. Highly recommended." },
      ],
    },
  ],
};

export const GUIDE: Greetings & { rooms: Line } = {
  hello: { clip: "wave", says: "Welcome! I'm Jules, and I'd love to show you round. The best bits, the whole year, or just one room?" },
  again: [
    { clip: "talk_happy", says: "Good to see you again! Shall we go for a walk? I know a few people here, and all of the paintings." },
    { clip: "present", says: "There you are. I was just about to set off. Which tour can I tempt you with?" },
    { clip: "talk_relaxed", says: "Hello again. The offer still stands: you bring the curiosity, I'll do the talking." },
  ],
  rooms: { clip: "present_right", says: "Happy to. There's a wing for every season, and a red room for the people who made it all. Which one?" },
};

const count = (amount: number) => amount.toLocaleString("en-GB");
const people = contributors.framed.length + contributors.others.length;
const busiest = Math.max(...contributors.days);
const busiestDay = new Date(Date.parse(contributors.from) + contributors.days.indexOf(busiest) * 24 * 60 * 60 * 1000);
const quietDays = contributors.days.filter((merged) => merged === 0).length;
const portraitFrom = Math.min(...contributors.framed.map((person) => person.merged));

/** The numbers are counted from museum-contributors.json. */
export const CURATOR: Greetings & Record<"room" | "busiest" | "quiet" | "portrait", Line> = {
  hello: { clip: "talk_relaxed", says: "Welcome. I'm Remy. The rest of the museum shows what was made. This room is about who made it." },
  again: [
    { clip: "nod", says: "Ah, you came back. Most people come for the features and stay for the faces." },
    { clip: "talk_happy", says: "Hello again. I was just straightening a frame. It was straight. I enjoy it." },
    { clip: "think", says: "Good, someone to talk to. The portraits are excellent company, but they let me do all the work." },
  ],
  room: {
    clip: "present",
    says: `${count(people)} people had a change accepted in Music Assistant this year, ${count(contributors.merged)} changes in all. ${count(contributors.framed.length)} hang here in a frame, and the other ${count(contributors.others.length)} are on the wall of names.`,
  },
  busiest: {
    clip: "present_right",
    says: `${busiestDay.toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" })}. ${count(busiest)} changes were accepted in a single day. You can't miss it in the skyline, it's the highest point of the year.`,
  },
  quiet: {
    clip: "talk_relaxed",
    says: `There were ${count(quietDays)} days without a single change. I like those too. Everybody needs an afternoon with the music on and the computer off.`,
  },
  portrait: {
    clip: "talk_happy",
    says: `Help make Music Assistant better. One accepted change puts you on the wall of names. The portraits begin at ${count(portraitFrom)} this year. We keep an empty frame ready.`,
  },
};
