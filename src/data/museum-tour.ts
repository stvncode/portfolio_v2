import type { Question } from "@/lib/museum/tour";
import type { Release } from "./museum";
import contributors from "./museum-contributors.json";

/** The two pieces of each wing you shouldn't miss, in walking order. */
export const HIGHLIGHTS: Record<Release, [string, string]> = {
  "2.8": ["sendspin-bridges", "party-mode-dashboard"],
  "2.9": ["sendspin-visualizer-hue-sync", "smart-playlists"],
  "2.10": ["ai-radio-dj", "music-quiz"],
  "2.11": ["sendspin-line-in", "household-sharing"],
};

/** What the guide says just inside each wing. */
export const WING_INTROS: Record<Release, string[]> = {
  "2.8": [
    "This is spring. Version 2.8 came out in March 2026, and it brought the house together.",
    "One player per speaker, mixed brands playing in sync, and a jukebox your guests can use.",
  ],
  "2.9": [
    "Summer! With the speakers sorted, version 2.9 turned to the music itself in June.",
    "Here you'll find a Discover page of your own, playlists that build themselves and lights that dance.",
  ],
  "2.10": [
    "Into autumn. Version 2.10 came out in August, and it was all about playing.",
    "A simpler player bar, smarter queues, a quiz for game night and a radio DJ that never sleeps.",
  ],
  "2.11": [
    "And here's winter. Version 2.11 landed in December, just in time for the holidays.",
    "It made Music Assistant feel like home for everyone in it, with music that belongs to each person.",
  ],
};

/** What the guide says in front of each exhibit, one line at a time. */
export const EXHIBIT_LINES: Record<string, string[]> = {
  "player-merging": [
    "We start with a tidy-up. One soundbar used to turn up three times in your list, and now it's just the one.",
    "Music Assistant picks the right way to reach it, quietly, behind the scenes.",
    "It was a big enough change that everyone's players had to be reset. The list has been tidy ever since.",
  ],
  "genres-explorer": [
    "Sometimes you don't want an artist, you want a mood. Fancy a jazz lounge? That's one click now.",
    "Every standard genre has its own icon, and since December you can give one a picture of your own.",
  ],
  "new-sources-speakers": [
    "A bit of everything on this wall, from Bandcamp to Austrian public radio. Have a look for your favourite tile.",
    "Ten new music sources in one release. Pandora was the first to arrive, back in January.",
  ],
  "karaoke-lyrics": [
    "Go on, nobody's watching. Well, everybody is, but that's rather the point of karaoke.",
    "The words light up line by line, and the host can have them light up just ahead of the singing.",
  ],
  "party-mode-dashboard": [
    "2.8 was called 'Let's get this party started', and this is why. Any screen becomes a jukebox.",
    "Your guests scan the code and add songs. There's nothing to install and no login.",
    "And if they really love a song, they can spend a credit to bump it up. Beta testers helped shape that.",
  ],
  "sendspin-bridges": [
    "For years people asked whether their Sonos and their Nest could ever play together.",
    "They can. Sonos, Chromecast and AirPlay speakers can share one group and stay in sync.",
    "It started as an early test in December 2025. The team called it the one everyone had been waiting for.",
  ],
  "discover-page": [
    "Think of it as a record-shop clerk who already knows your taste. Not feeling today's picks? Hit refresh.",
    "Since July you can also drag the rows into your own order, and hide the ones you don't need.",
  ],
  shortcuts: [
    "A small one, but you'll use it every day. Right-click, add to shortcuts, and it lives in the sidebar.",
    "It isn't only for playlists. Artists, albums, radio stations, podcasts and audiobooks fit there too.",
  ],
  "sonic-similarity-search": [
    "Type something like 'mellow acoustic evening' and see what comes back.",
    "No streaming account needed, just your own collection. The listening happens on your own machine.",
    "It even understands 'not' and 'no' these days.",
  ],
  "smart-fades-beat-matching": [
    "Follow the light from one turntable to the other. That's the handover, and it lands right on the beat.",
    "In the ten seconds before the fade, a song drifts to the speed of the next one.",
    "Later in the summer it also learned to hear singing, so two voices don't talk over each other.",
  ],
  "sendspin-visualizer-hue-sync": [
    "This is what happens when your lights can hear the music. Mind your dance moves.",
    "Add your Philips Hue lights to a group that's playing, and they follow the beat of the track.",
    "The beat comes from the same listening that times the crossfades in Smart Fades.",
  ],
  "smart-playlists": [
    "Highly rated 90s indie rock you haven't played in a month? Set that up once.",
    "From then on the playlist keeps itself fresh as your library changes.",
    "Or start from up to ten songs, artists, albums or playlists you love, and it finds music to match.",
  ],
  "player-bar": [
    "This one was designed in the open. The community saw it as a sketch long before a line of code was written.",
    "Three things up front: choose a player, group your speakers, set the volume.",
  ],
  autoplay: [
    "The last song on the playlist doesn't have to mean the end of the evening anymore.",
    "You may know it by its old name, Don't Stop the Music.",
    "It's polite, too. After a podcast it looks for the next episode, and doesn't jump to a song.",
  ],
  "smart-shuffle": [
    "No more 'random' that somehow plays the same five songs.",
    "It looks at what you played lately, and whatever you just heard goes to the back of the line.",
    "It can blend several albums and playlists into one mix, and refills it as you listen.",
  ],
  "milkdrop-visualizer": [
    "Yes, it really is dancing to the song. Old Winamp fans, take a moment.",
    "Since November the visuals can take their colours from the artwork of the song.",
  ],
  "ai-radio-dj": [
    "Remember the DJ who kept you company on the drive home? This one lives on your own server.",
    "It introduces the songs, and reads you the weather and the news in between.",
    "Each spoken part is made about a minute before it airs, so the weather is always up to date.",
  ],
  "music-quiz": [
    "Was that hit from '87 or '92? Fair warning, this one has started a few heated family debates.",
    "It opened in August with three games: guess the song, build a timeline and answer trivia.",
    "Everyone joins on their own phone, and the winners get a podium with confetti.",
  ],
  "setup-wizard": [
    "Fitting that this one hangs by the door. It's the welcome every new user gets now.",
    "It asks how you'd like to use Music Assistant, then adds your music and speakers one step at a time.",
  ],
  "artist-album-pages": [
    "This is where listeners spend most of their time, so it got the full makeover.",
    "Not one for biographies? Edit rows and hide it. The page remembers how you like it.",
  ],
  "multichannel-players": [
    "Remember 'one speaker, one player' back in the spring hall? Same idea, one size up.",
    "A whole stereo pair becomes one player. So does an Apple TV with its HomePods.",
  ],
  marketplace: [
    "More than 140 music sources, players and plugins, all on one page.",
    "Add Spotify and it'll gently point you to Spotify Connect, and tell you why.",
    "None of that thinking leaves your house. The suggestions are worked out on your own server.",
  ],
  statistics: [
    "No need to wait for an end-of-year recap. Everyone in the house gets their own, any day they like.",
    "There's your busiest day, your peak hour, and a map of your listening through the week.",
  ],
  "sendspin-line-in": [
    "Put a record on in the living room and hear it in the kitchen, the bedroom, even the garden.",
    "The turntable plugs into a small Sendspin device, and from there it plays on any speaker you have.",
    "The groundwork was laid in 2.10. The first devices that could do it arrived with 2.11.",
  ],
  "household-sharing": [
    "Here she is, the star of the collection. Every person in the house now has their own music.",
    "Your own accounts, your own favourites, your own recommendations. Share them, or keep them to yourself.",
    "So the kids can play their new favourite forty times without your Discover page noticing.",
  ],
};

/** What the guide asks in each wing, and the exhibit it is asked at. */
export const WING_QUESTIONS: Record<Release, Question & { at: string }> = {
  "2.8": {
    at: "party-mode-dashboard",
    ask: "Quick one before we go. What does a guest need to add a song to the party?",
    answers: [
      { text: "The app and a password", right: false, reply: "Luckily not! There's no app and no login. A phone and the QR code will do." },
      { text: "Just their phone", right: true, reply: "Scan the QR code, pick a song, and you're part of the party." },
      { text: "The host's permission for every song", right: false, reply: "The host sets the rules, but doesn't have to approve each song. Scan the QR code and you're in." },
    ],
  },
  "2.9": {
    at: "smart-playlists",
    ask: "So how does a smart playlist know what belongs in it?",
    answers: [
      { text: "It follows rules you set once", right: true, reply: "You write the recipe, and the playlist does the cooking." },
      { text: "You add every song by hand", right: false, reply: "That's the classic kind, and it's still lovely. This one fills itself from rules you set once." },
      { text: "It copies the charts", right: false, reply: "No charts here. You set the rules once, and it picks from your own library." },
    ],
  },
  "2.10": {
    at: "music-quiz",
    ask: "A quiz about the quiz! How many ways to play did it open with in August?",
    answers: [
      { text: "One", right: false, reply: "It did begin that way, but a day later there were more. By August there were three." },
      { text: "Four", right: false, reply: "So close! The fourth game arrived in November. In August there were three." },
      { text: "Three", right: true, reply: "Three it is. And a fourth joined in November, so there's more to argue about." },
    ],
  },
  "2.11": {
    at: "household-sharing",
    ask: "Say everyone at home has their own music account. You press play. Whose account does it use?",
    answers: [
      { text: "The one that was added first", right: false, reply: "That was closer to the old way. Now it goes by who pressed play, so it uses yours." },
      { text: "Mine", right: true, reply: "Yours, indeed. Whoever presses play listens through their own account." },
      { text: "Everyone's at once", right: false, reply: "That would be quite the choir! It uses the account of whoever pressed play, so yours." },
    ],
  },
};

const [first, second, third] = contributors.framed;
const people = contributors.framed.length + contributors.others.length;
const podiumShare = Math.round(((first.merged + second.merged + third.merged) / contributors.merged) * 100);
const once = contributors.others.filter(([, merged]) => merged === 1).length;

/** What the guide says at each stop in the contributors' room. */
export const CONTRIBUTOR_LINES = {
  intro: [
    "This room isn't about features. It's about the people who made them.",
    `Music Assistant is open source. This year ${people} people contributed ${count(contributors.merged)} changes to the server and the app.`,
  ],
  podium: [
    `These three made the most changes this year. ${first.login} leads with ${count(first.merged)}.`,
    `${second.login} made ${count(second.merged)}, and ${third.login} made ${count(third.merged)}.`,
    `Together that's ${podiumShare}% of everything in this room. The other ${contributors.framed.length - 3} portraits are on the side walls.`,
  ],
  names: [
    `And here's everyone else: ${contributors.others.length} more names, in marble.`,
    `${once} of them made exactly one change. One is all it takes to be on this wall.`,
  ],
  emptyFrame: [
    "One last stop. This frame is empty, and that's on purpose.",
    "It's waiting for the next contributor. The code is open to everyone, so it could be you.",
  ],
};

/** A whole number with a comma between the thousands. */
function count(value: number): string {
  return value.toLocaleString("en-US");
}
