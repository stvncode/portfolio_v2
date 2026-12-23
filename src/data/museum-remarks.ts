import type { TalkClip } from "@/lib/museum/talk";

/** Something said, and what their body does meanwhile. */
export interface Line {
  says: string;
  clip: TalkClip;
}

/** Something said that asks for an answer: what you can say to it, and what they say to that. */
export interface Exchange extends Line {
  answers: ({ text: string } & Line)[];
}

/** What visitors say in front of each exhibit, by exhibit id. Any visitor can say any of it. */
export const REMARKS: Record<string, Exchange[]> = {
  "player-merging": [
    {
      clip: "laugh",
      says: "Three names for one soundbar. It sounds like it was on the run. Did a speaker of yours ever show up three times?",
      answers: [
        { text: "Three times, every time", clip: "nod", says: "Then this painting is for you. Same soundbar, one name, and Music Assistant sorts out the rest behind the scenes." },
        { text: "No, just the once", clip: "talk_relaxed", says: "Lucky you. This one speaks AirPlay, Chromecast and DLNA, so it used to get in line three times." },
      ],
    },
    {
      clip: "think",
      says: "I read that every player had to be reset for this. A big clear-out, for a shorter list. Would you have done it?",
      answers: [
        { text: "Yes, a tidy list is worth it", clip: "nod", says: "Same here. One evening of grumbling, and then peace." },
        { text: "I'd have kept all three", clip: "laugh", says: "A collector. You can split them apart again these days, if you ever miss the crowd." },
      ],
    },
  ],
  "genres-explorer": [
    {
      clip: "think",
      says: "Indie rock lives under Rock here. Somebody had to draw the family tree. Where does your music belong?",
      answers: [
        { text: "Somewhere under Rock", clip: "nod", says: "A big family. The variations are folded in, so there's only one door to knock on." },
        { text: "It doesn't fit in any box", clip: "talk_happy", says: "Then change the boxes. You can link and merge genres until they make sense to you." },
      ],
    },
    {
      clip: "talk_relaxed",
      says: "Pick a mood, press play. You don't have to think of an artist at all. What would you pick right now?",
      answers: [
        { text: "A jazz lounge", clip: "nod", says: "Dim the lights, then. Every genre has its own play button, so it's a short trip." },
        { text: "Something loud", clip: "laugh", says: "In a museum. I like you. Perhaps wait until Frankie is at the other end of the building." },
      ],
    },
  ],
  "new-sources-speakers": [
    {
      clip: "present",
      says: "Ten new music sources in one spring. I keep looking for one I've never heard of. Which tile caught your eye?",
      answers: [
        { text: "The Austrian radio", clip: "talk_happy", says: "ORF, the public broadcaster. A little holiday for your ears." },
        { text: "Bandcamp, of course", clip: "nod", says: "A fine choice. It arrived within a week of SomaFM and ORF. A busy January." },
      ],
    },
    {
      clip: "talk",
      says: "I like that the small services hang right beside the big ones. Nobody gets the best spot. Do you use a small one?",
      answers: [
        { text: "Yes, and nobody knows it", clip: "talk_happy", says: "That makes it even nicer to find it on a museum wall." },
        { text: "No, just a big one", clip: "shrug", says: "Nothing wrong with that. There may be something here for a rainy afternoon, though." },
      ],
    },
  ],
  "karaoke-lyrics": [
    {
      clip: "talk_happy",
      says: "Every line lights up as it's sung, so you can't blame it on not knowing the words. Would you sing?",
      answers: [
        { text: "Hand me the microphone", clip: "clap", says: "Good! The lyrics fill the whole screen, so even the back row can join in." },
        { text: "Only behind a closed door", clip: "laugh", says: "The shower has launched many careers. That's all I'll say." },
      ],
    },
    {
      clip: "present",
      says: "The QR code stays in the corner, even in the middle of a chorus. Someone is always lining up the next song. What would you add?",
      answers: [
        { text: "A power ballad", clip: "laugh", says: "Brave. Everyone knows the chorus, and nobody can reach it." },
        { text: "Something without words", clip: "nod", says: "Clever. An instrumental is the safest karaoke there is." },
      ],
    },
  ],
  "party-mode-dashboard": [
    {
      clip: "present",
      says: "Guests scan the code and pick the songs. No app, no login. It does take some trust. Would you let your guests choose?",
      answers: [
        { text: "Of course, it's a party", clip: "talk_happy", says: "That's the spirit. And a guest who really loves a song can spend a credit to move it up." },
        { text: "Not without supervision", clip: "nod", says: "You'd still be the host. You can slow the guests down, or switch their access off altogether." },
      ],
    },
    {
      clip: "laugh",
      says: "One queue, a room full of people, and somebody always asks for the same song again. Who is that at your parties?",
      answers: [
        { text: "That would be me", clip: "laugh", says: "Then I have news. Guests can't add a song that's already in the queue, unless the host allows it." },
        { text: "A friend, every single time", clip: "nod", says: "Every party has one. Here, a song that's already in the queue can't be added again, unless the host is feeling kind." },
      ],
    },
  ],
  "sendspin-bridges": [
    {
      clip: "think",
      says: "Four speakers, four shapes, all landing on the same beat. I've been standing here for a while. Do you see one that's late?",
      answers: [
        { text: "Not a single one", clip: "nod", says: "Me neither. Imagine that with a Sonos in the lounge and a Nest in the kitchen. That's what this is about." },
        { text: "The small one, maybe", clip: "laugh", says: "I had my doubts about that one too. They do say that Chromecast often needed some tuning by hand." },
      ],
    },
    {
      clip: "talk_happy",
      says: "Different brands, playing together. It's like a family dinner that went well. Do your speakers get along?",
      answers: [
        { text: "Perfectly in step", clip: "talk_happy", says: "Then you know the feeling. One group, one beat, no echo in the hallway." },
        { text: "They don't even talk", clip: "present", says: "That's what the arch is for. It's the bridge between them, so a mixed group can stay in step." },
      ],
    },
  ],
  "discover-page": [
    {
      clip: "talk",
      says: "Top picks right at the front, like a record shop where they know your face. Do you trust a recommendation?",
      answers: [
        { text: "If it knows my taste", clip: "laugh", says: "And if it's having an off day, there's a refresh button. Try that in a real shop." },
        { text: "I'd rather dig myself", clip: "nod", says: "Then keep scrolling. There are rows of new tracks and new albums underneath to dig through." },
      ],
    },
    {
      clip: "think",
      says: "They called this the first step of a gradual redesign. I admire people who can stop after one step. What would you open first?",
      answers: [
        { text: "The new albums", clip: "nod", says: "Same. And you can drag the rows into your own order, so that one could sit near the top." },
        { text: "Whatever is at the top", clip: "laugh", says: "Honest. Then it helps that the top is full of picks for you." },
      ],
    },
  ],
  shortcuts: [
    {
      clip: "talk_relaxed",
      says: "It was just an empty bit of menu, and now it has a purpose. I find that oddly moving. What would you pin first?",
      answers: [
        { text: "My favourite playlist", clip: "nod", says: "The classic. Right-click, add to shortcuts, and it lives in the sidebar from then on." },
        { text: "An audiobook", clip: "talk_happy", says: "That works too. So do podcasts, radio stations and even whole genres." },
      ],
    },
    {
      clip: "laugh",
      says: "You can drag these into any order you like. There goes my evening. Are you a tidy person?",
      answers: [
        { text: "Everything in its place", clip: "nod", says: "Then you'll like this: delete something you've pinned, and its shortcut disappears by itself." },
        { text: "My desk says otherwise", clip: "laugh", says: "Start with one shortcut, then. One is always in the right order." },
      ],
    },
  ],
  "sonic-similarity-search": [
    {
      clip: "think",
      says: "You describe how a song sounds, and it goes looking. No title, no artist. How would you describe your favourite?",
      answers: [
        { text: "Mellow, with a guitar", clip: "talk_relaxed", says: "Type that in and see what comes back. It searches your own collection." },
        { text: "Loud, and proud of it", clip: "laugh", says: "It listens for mood and energy, so I think you'd be understood." },
      ],
    },
    {
      clip: "talk",
      says: "It listens to the files you already have, and all of that happens at home. What would it make of your collection?",
      answers: [
        { text: "It would be impressed", clip: "nod", says: "I'm sure. And it finds songs that sound alike, so your own files can keep the music going." },
        { text: "It would have questions", clip: "laugh", says: "At least they'd stay between the two of you. It all runs on your own machine." },
      ],
    },
  ],
  "smart-fades-beat-matching": [
    {
      clip: "talk_happy",
      says: "Walk from one turntable to the other and the beat never trips. I've done it four times now. Have you tried it?",
      answers: [
        { text: "Yes, very slowly", clip: "nod", says: "Slowly is right. A song eases into the tempo of the next one in the ten seconds before the fade." },
        { text: "Not yet", clip: "present", says: "Start at one end and take your time. If you nod along, people will think you're a DJ." },
      ],
    },
    {
      clip: "think",
      says: "One song rolls into the next, right on the beat. I used to cough in that gap. Do you miss the silence?",
      answers: [
        { text: "A little, to be honest", clip: "talk_relaxed", says: "I understand. You can switch Smart Fades on and off right from the queue, so the silence is still there if you want it." },
        { text: "Not at a party", clip: "nod", says: "Exactly. It even tries to keep two singers from overlapping. That's more than most parties manage." },
      ],
    },
  ],
  "sendspin-visualizer-hue-sync": [
    {
      clip: "talk_happy",
      says: "Those bulbs follow the real beat of the song. They're better at it than I am. Do you dance?",
      answers: [
        { text: "When nobody's looking", clip: "laugh", says: "The lights won't tell. They only care about the beat." },
        { text: "I let the lights do it", clip: "nod", says: "Philips Hue lights can, with the plugin. You stay on the sofa and take the credit." },
      ],
    },
    {
      clip: "present",
      says: "Colours from the album cover can travel along with the music now. Which cover would you want to stand in?",
      answers: [
        { text: "Something bright", clip: "talk_happy", says: "Sunglasses on, then. The room would thank you for it." },
        { text: "Black and white, please", clip: "laugh", says: "A very tasteful disco. I'd come." },
      ],
    },
  ],
  "smart-playlists": [
    {
      clip: "talk",
      says: "You write the recipe, and the playlist cooks itself. Now I'm hungry. What would your recipe be?",
      answers: [
        { text: "The nineties, top rated", clip: "nod", says: "Add 'not played in a month' and it'll feel new again. It keeps itself fresh as your library changes." },
        { text: "A pinch of everything", clip: "talk_happy", says: "Then start from a few things you love, up to ten, and it goes looking for music to match." },
      ],
    },
    {
      clip: "laugh",
      says: "There's a rule for songs you haven't played in a while. It feels like a gentle reminder to call home. Do you forget your music?",
      answers: [
        { text: "All the time", clip: "nod", says: "Then that rule is for you. Old favourites come back without any digging." },
        { text: "I remember every song", clip: "talk_relaxed", says: "Then pick a year or a genre instead, and let the playlist fill itself." },
      ],
    },
  ],
  "player-bar": [
    {
      clip: "present",
      says: "This started as a sketch, and the community saw it before anyone wrote a line of code. Would you show a first sketch?",
      answers: [
        { text: "Yes, that's when it helps", clip: "nod", says: "I think so too. By the time it's finished, nobody dares to say a button is in the wrong place." },
        { text: "Only when it's finished", clip: "laugh", says: "I'd be the same. Then again, what they ended up with is lovely and calm." },
      ],
    },
    {
      clip: "think",
      says: "Choose a player, group the speakers, set the volume. Three things, and I still look for a fourth. Is less better?",
      answers: [
        { text: "Less is plenty", clip: "nod", says: "Agreed. On a phone the whole thing even got about a third shorter." },
        { text: "I like my buttons", clip: "talk_relaxed", says: "On a computer, the favourite and queue buttons always stay in view. That should get you through." },
      ],
    },
  ],
  autoplay: [
    {
      clip: "talk_relaxed",
      says: "The last song ends, and the music simply carries on. No sudden quiet at dinner. What should come after your last song?",
      answers: [
        { text: "Something similar", clip: "nod", says: "That's one of the choices. The others are your own library, or a playlist you pick." },
        { text: "Bedtime", clip: "laugh", says: "Fair. It's a switch on the queue screen, so you can leave it off and sleep well." },
      ],
    },
    {
      clip: "think",
      says: "It used to be called Don't Stop the Music. Now it's Autoplay. Shorter, but harder to sing. Which do you prefer?",
      answers: [
        { text: "The old name", clip: "laugh", says: "It had something. The new one does the same job, and you get to choose where the next songs come from." },
        { text: "The new one", clip: "nod", says: "Practical. And after an audiobook it looks for the next one, instead of jumping to music." },
      ],
    },
  ],
  "smart-shuffle": [
    {
      clip: "present",
      says: "Look, the records that just played ride round to the back of the line. Very polite. Does your shuffle repeat itself?",
      answers: [
        { text: "The same five songs", clip: "laugh", says: "Everybody has those five. Here, whatever you just heard goes to the back." },
        { text: "I never shuffle", clip: "nod", says: "An album person. You can still admire the conveyor belt." },
      ],
    },
    {
      clip: "talk_happy",
      says: "Four stacks of records, one funnel. Two albums and two playlists, all in one mix. What would you throw in?",
      answers: [
        { text: "Jazz and heavy metal", clip: "laugh", says: "What an evening. It can line up songs by tempo and energy too, so it might even work." },
        { text: "One album, in order", clip: "nod", says: "Then the funnel isn't for you, and I respect that." },
      ],
    },
  ],
  "milkdrop-visualizer": [
    {
      clip: "talk_relaxed",
      says: "Computers used to do this whenever you played a song. I could stare at it for an hour. Do you remember Winamp?",
      answers: [
        { text: "Of course I do", clip: "nod", says: "Then take a moment. Most people do here. It's dancing to whatever is playing." },
        { text: "Wina-what?", clip: "laugh", says: "An old music player. It had pictures like these, and people watched them instead of working." },
      ],
    },
    {
      clip: "think",
      says: "I came for the exhibits and stayed for the swirls. They can take their colours from the song's cover now. What do you see in it?",
      answers: [
        { text: "A jellyfish, dancing", clip: "laugh", says: "Now I can't see anything else. A jellyfish with good rhythm, too." },
        { text: "An old screensaver", clip: "talk", says: "Screensavers never listened, though. This one moves with the song." },
      ],
    },
  ],
  "ai-radio-dj": [
    {
      clip: "laugh",
      says: "The sign says ON AIR, so I've been whispering. Then I noticed the booth is empty. Do you miss a radio host at home?",
      answers: [
        { text: "The bad jokes most of all", clip: "laugh", says: "You can give this one its own personality and voice. The jokes are between you and your server." },
        { text: "I'm here for the songs", clip: "nod", says: "Then ask for fewer breaks. You decide what gets said, and how often." },
      ],
    },
    {
      clip: "present",
      says: "Weather, news and a word about the next song, all from your own server. What would you want to hear in between?",
      answers: [
        { text: "The weather, please", clip: "nod", says: "Good choice. It's made about a minute before it airs, so it should still be true." },
        { text: "Nothing, just music", clip: "shrug", says: "Then simply enjoy it as a very handsome microphone." },
      ],
    },
  ],
  "music-quiz": [
    {
      clip: "talk_happy",
      says: "Guess the song, or guess when it came out. I'm good at one of those, and I'm not saying which. How is your music memory?",
      answers: [
        { text: "Dangerously good", clip: "laugh", says: "Try the timeline, then. Putting hits in the right order has started a few family debates." },
        { text: "I hum, I don't do titles", clip: "talk", says: "There's a newer game where the title appears letter by letter. You'd still have to type it first, though." },
      ],
    },
    {
      clip: "talk",
      says: "Everyone joins on their own phone with a code. No app, so no excuses. Would you play, or be the host?",
      answers: [
        { text: "Play, and win", clip: "clap", says: "There's a podium with confetti for people like you." },
        { text: "Host. I like the power", clip: "laugh", says: "You'd get to pick the playlists. That's more power than it sounds." },
      ],
    },
  ],
  "setup-wizard": [
    {
      clip: "talk_happy",
      says: "It starts by asking how you'd like to use it. That's a nice way to begin. Would you go for standard or expert?",
      answers: [
        { text: "Standard, please", clip: "nod", says: "The clean view. It walks you through your music and your speakers, one step at a time." },
        { text: "Expert, every option", clip: "laugh", says: "I had a feeling. You get every switch there is, and I hope you'll be very happy together." },
      ],
    },
    {
      clip: "talk_relaxed",
      says: "A proper welcome, hung right by the door where it belongs. Do you usually read the instructions first?",
      answers: [
        { text: "Always, front to back", clip: "nod", says: "Then you'd enjoy this. Small steps, a recap at the end and a short tour after that." },
        { text: "Only when it's smoking", clip: "laugh", says: "Then this is for you. It asks the questions, so you don't have to go looking for the settings." },
      ],
    },
  ],
  "artist-album-pages": [
    {
      clip: "present",
      says: "A big picture at the top, and then rows you can put in your own order. What would be your first row?",
      answers: [
        { text: "The top tracks", clip: "nod", says: "Straight to the point. And it remembers how you arranged things." },
        { text: "The biography", clip: "talk_happy", says: "A reader! It's in there, along with similar artists, albums and singles." },
      ],
    },
    {
      clip: "laugh",
      says: "You can hide any row you don't need. I wish my living room worked like that. Which row would you hide?",
      answers: [
        { text: "The biography", clip: "nod", says: "Music first, then. Edit rows, hide it, and nobody's feelings get hurt." },
        { text: "None, I like it all", clip: "talk_relaxed", says: "Then make yourself comfortable. A song's page even has the lyrics and the other versions of it." },
      ],
    },
  ],
  "multichannel-players": [
    {
      clip: "think",
      says: "Left, right and a small box for the low notes, all joined by one ring. How many speakers do you listen to at once?",
      answers: [
        { text: "Two, in stereo", clip: "nod", says: "Then this is about you. A stereo pair from Sonos, HomePod or WiiM shows up as one player now." },
        { text: "One, in the kitchen", clip: "talk_relaxed", says: "One is a fine number. That's rather the point of this piece." },
      ],
    },
    {
      clip: "talk",
      says: "With a stereo pair there's exactly one good seat, right in the middle. Do you take it?",
      answers: [
        { text: "Every time", clip: "laugh", says: "As you should. This one even shows the layout, so you know which speaker is left and which is right." },
        { text: "I leave it for others", clip: "nod", says: "That's true friendship. You still get to choose the record, I hope." },
      ],
    },
  ],
  marketplace: [
    {
      clip: "present",
      says: "More than 140 sources, players and plugins on one page. I only came in for one thing. Do you browse or search?",
      answers: [
        { text: "I search, then leave", clip: "nod", says: "You can type the name of something you own, like HomePod, and it finds what makes it work." },
        { text: "I browse for hours", clip: "laugh", says: "They made the list easier to look through. Your hours may turn into minutes, sorry." },
      ],
    },
    {
      clip: "talk",
      says: "It suggests things, and then it tells you why. Most shops keep that part to themselves. Do you like a suggestion?",
      answers: [
        { text: "If it says why", clip: "nod", says: "It does. And the thinking happens on your own server, so nobody else has to know." },
        { text: "I know what I need", clip: "shrug", says: "Then walk straight past that shelf. The rest of the page is one long list to look through." },
      ],
    },
  ],
  statistics: [
    {
      clip: "talk_relaxed",
      says: "Your busiest day, your peak hour, a heatmap of the week. It's a diary you never had to write. What would yours say?",
      answers: [
        { text: "Mondays need music", clip: "nod", says: "Don't they just. You'd see it on the heatmap, hour by hour." },
        { text: "One song, 300 times", clip: "laugh", says: "Then it would be right there in the top tracks. Wear it with pride." },
      ],
    },
    {
      clip: "laugh",
      says: "Everyone at home gets their own page. No more blaming somebody else for the top song. What would be at the top of yours?",
      answers: [
        { text: "Something I'm proud of", clip: "talk_happy", says: "Then leave the page open when guests come round." },
        { text: "I'd rather not say", clip: "nod", says: "I won't ask. Whoever is admin at home can look it up, though, so be nice to them." },
      ],
    },
  ],
  "sendspin-line-in": [
    {
      clip: "talk_happy",
      says: "The record spins in the living room, and all the little rooms light up. I want to move in. Which room would you take?",
      answers: [
        { text: "The kitchen", clip: "nod", says: "Records and pancakes. You've thought about this." },
        { text: "The garden", clip: "talk_relaxed", says: "Vinyl in the sun, while the record player stays safely indoors. Very wise." },
      ],
    },
    {
      clip: "think",
      says: "Side A in every room at once. But someone still has to walk back and turn it over. Is it worth it?",
      answers: [
        { text: "Always", clip: "nod", says: "I think so too. Some devices even notice when the record starts, and play it on the speaker you chose." },
        { text: "I'd stream it instead", clip: "laugh", says: "Fair. But nobody ever gathered round to watch a stream begin." },
      ],
    },
  ],
  "household-sharing": [
    {
      clip: "present",
      says: "So this is the famous one. Everybody has their own music, under one roof. Who mixes up your recommendations?",
      answers: [
        { text: "The children", clip: "laugh", says: "The same song forty times, I suppose. With their own account, that stays on their side of the house." },
        { text: "I manage that myself", clip: "nod", says: "A thumbs-down helps, then. It keeps what you don't like out of the music picked for you." },
      ],
    },
    {
      clip: "laugh",
      says: "They put a rope around a picture about sharing. I like that. What would you keep to yourself?",
      answers: [
        { text: "My guilty pleasures", clip: "nod", says: "Then keep that source private. Or share it, or open it to all. The rope is only for the painting." },
        { text: "Nothing, have it all", clip: "talk_happy", says: "Generous! New playlists are shared with the home anyway, unless you keep them to yourself." },
      ],
    },
  ],
};
