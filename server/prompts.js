'use strict';
// Word lists and prompts for the newer games. All original, written for this app.

// Wordle duel: common five-letter words.
const WORDS5 = `about above actor adore after again album alive angel apple april arrow atlas award beach beard begin berry
birth blank blend bliss bloom board brain brave bread brick bride bring brush cabin candy carry chair charm chase cheek
chess chill cloud clock coast cocoa coral couch cover craft crane cream crown curly dance daisy dates dream dress drink
eager early earth elbow ember enjoy equal extra fairy faith feast field final flame float flour flute focus forty fresh
frost fruit funny ghost giant glass globe glove grace grain grape grass great green guess guest habit happy heart honey
horse hotel house human ideal image jelly jolly juice kayak kitty knife laugh lemon level light lilac linen lucky lunar
magic mango maple march match melon merry metal minty money month moose movie music night noble north ocean olive
orbit paint panda party peach pearl petal phone piano pilot pizza plant plaza poems pouch power queen quiet quilt radio
rainy relax ridge river roast robin rough round royal salad sauce scarf scene shine shore sleep smile snack snowy solar
spark spice spoon sport stamp starry stars steam stone storm story sugar sunny sweet table tango teddy thank tiger toast
token tower train treat tulip uncle unity vapor velvet video vivid voice waltz watch water whale wheat world write yacht
young zebra`.split(/\s+/).filter((w) => /^[a-z]{5}$/.test(w));

// Draw and guess: easy things to sketch.
const DRAW_WORDS = ['cat', 'dog', 'house', 'tree', 'sun', 'moon', 'star', 'heart', 'flower', 'car', 'boat', 'fish', 'pizza',
  'cake', 'ice cream', 'balloon', 'rainbow', 'cloud', 'umbrella', 'snowman', 'rocket', 'guitar', 'glasses', 'hat', 'shoe',
  'bicycle', 'apple', 'banana', 'cupcake', 'coffee', 'book', 'phone', 'clock', 'key', 'candle', 'bee', 'butterfly', 'bird',
  'snail', 'turtle', 'whale', 'mountain', 'beach', 'castle', 'crown', 'ring', 'kiss', 'teddy bear', 'airplane', 'train',
  'mushroom', 'cactus', 'lightbulb', 'ghost', 'pumpkin', 'present', 'camera', 'bed', 'couch', 'popcorn', 'donut', 'cherry',
  'strawberry', 'spider', 'owl', 'penguin', 'frog', 'robot', 'sword', 'tent', 'campfire', 'kite', 'envelope', 'lock'];

// Trivia about each other: one of you answers about yourself, the other guesses.
const TRIVIA = ['Favourite snack', 'Favourite colour', 'Dream holiday spot', 'Comfort movie', 'Go-to coffee or tea order',
  'Biggest pet peeve', 'Favourite season', 'Celebrity crush', 'First thing you do in the morning', 'Favourite song right now',
  'Pizza topping of choice', 'Childhood dream job', 'Favourite animal', 'Most-used emoji', 'Ideal date night',
  'Favourite dessert', 'Hidden talent', 'Fear you would never admit in public', 'Favourite holiday', 'Morning or night person',
  'Best gift you ever got', 'Favourite smell', 'Guilty-pleasure show', 'Least favourite chore', 'Dream car',
  'Favourite fast food place', 'Favourite board or video game', 'Song you would sing at karaoke', 'Sweet or salty',
  'Favourite place you have ever been', 'Favourite thing about me', 'What you would buy first if you won the lottery',
  'Favourite breakfast', 'Superpower you would pick', 'Favourite cartoon as a kid', 'Biggest goal this year',
  'Love language', 'Favourite type of weather', 'Shoe size', 'Favourite cereal'];

// Truth or dare: sweet, funny and flirty/spicy (never explicit), all doable over a call, voice note or text.
const TRUTHS = ['What was your very first impression of me?', 'When did you know you really liked me?',
  'What is your favourite photo of me, and why?', 'What is something about me you have never told me you love?',
  'What is the most romantic thing you have ever imagined us doing?', 'Which of my outfits is your favourite?',
  'What is a song that makes you think of me?', 'What is the cheesiest thing you have ever thought about me?',
  'What do you miss most about me when we are apart?', 'What is one thing you want us to do on our next date?',
  'Have you ever reread our old messages? Which one?', 'What is your favourite nickname for me?',
  'What is something you were nervous to tell me?', 'What is the sweetest dream you have had about us?',
  'What little habit of mine is secretly adorable?', 'What is the best kiss you have ever had (with me, obviously)?',
  'If you could teleport to me right now, what is the first thing you would do?', 'What is one thing I do that makes you blush?',
  'What was going through your head on our first call or date?', 'What is your favourite thing about my voice?',
  'What is a promise you want to make to me?', 'Which of my texts made you smile the most?',
  'What is something you want to learn about me that you do not know yet?', 'What do you think our future home looks like?',
  'What is one thing you would change about our first date?', 'What is your favourite memory with me so far?',
  'Rate how much you miss me right now from 1 to 10. Be honest.', 'What is the most jealous you have ever felt?',
  // more couples prompts (added Dec 2026)
  'What is the first thing you noticed about me?', 'What is a small thing I do that makes your whole day better?',
  'When do you feel closest to me, even from far away?', 'What is one thing you want to do the first day we are together again?',
  'What was the moment you realised you were falling for me?', 'What is your favourite way I say goodnight?',
  'Which of our inside jokes is your favourite?', 'What is a trip you dream of taking with me?',
  'What did you think the first time you heard my voice?', 'What is something you have never asked me but always wanted to?',
  'What is your favourite thing we do on calls?', 'What would our perfect lazy Sunday look like?',
  'What is one thing about me you would brag about to a stranger?', 'Which song would play at our first dance?',
  'What is something you are proud of me for?', 'What is your favourite thing I have ever sent you?',
  'If we had a pet together, what would we name it?', 'What do you do when you miss me the most?',
  'What is the silliest thing that made you think of me this week?', 'What is one habit of yours you hope I never find out about?',
  'What is your love language, honestly?', 'What is the nicest compliment anyone has given you?',
  'What is a goal you want us to reach together this year?', 'What is your favourite photo of us together?',
  'What would you cook for me on our first night together?', 'What is something you have learned from me?',
  'What is your biggest pet peeve about texting?', 'Which movie couple reminds you of us?',
  'What is the most spontaneous thing you would do for me?', 'What do you think I am like as a morning person?',
  'What is the longest you have ever stared at my photo?', 'What is one tradition you want us to start?',
  'What part of my personality surprised you the most?', 'If you could relive one of our calls, which one would it be?',
  'What is your favourite way to be comforted when you are sad?', 'What would you write on a billboard for me?',
  'What is the sweetest thing I have ever done for you?', 'What are three words you would use to describe us?',
  'What is your secret talent I do not know about?', 'What made you smile today before talking to me?',
  // fresh batch (Dec 2026): funny + spicy, long-distance friendly
  'What is the most ridiculous thing you have done just to get my attention?', 'What is the weirdest thing you have ever googled? Be honest.',
  'If I were a snack, what snack would I be and why?', 'What is the most embarrassing song on your playlist right now?',
  'What is the dumbest argument you have ever had with someone?', 'If we swapped bodies for a day, what is the first thing you would do?',
  'What is your most chaotic late-night purchase?', 'What is the strangest dream you have ever had about me?',
  'What is a lie you told as a kid that you somehow got away with?', 'If our relationship were a reality TV show, what would it be called?',
  'What is the most embarrassing thing in your search history you would let me see?', 'What is one food you secretly eat in a really weird way?',
  'Who would play you in a movie about us, and who would play me?', 'What is the pettiest reason you have ever been annoyed at someone?',
  'What is your go-to karaoke song when nobody is watching?', 'What is the worst haircut you have ever had?',
  'If you could only text me in GIFs for a whole day, which GIF would you use the most?', 'What is something silly you do when you think nobody is looking?',
  'What is the funniest thing you have ever done on a video call by accident?', 'If you had to describe me as a video game character, who would I be?',
  'What is your most irrational fear?', 'What is the longest you have pretended to understand something you had no clue about?',
  'What would your villain origin story be?', 'What is one thing you would never do, even for a million dollars?',
  'What is the cheesiest pickup line you have ever used, or secretly wanted to?', 'What is your most embarrassing autocorrect fail?',
  'If you could prank me once with zero consequences, what would you do?', 'What is the most childish thing you still enjoy?',
  'What nickname would you give me if I were a cat?', 'What is the most random thing that makes you think of me?',
  'What was the first thing about me that you found attractive?', 'What is the boldest thing you have ever wanted to text me but chickened out of?',
  'What do I wear that drives you the most crazy?', 'What is your favourite place to be kissed?',
  'What is the most attractive thing I do without realising it?', 'If we had one night with no distance between us, how would it start?',
  'What is the flirtiest thought you have had about me this week?', 'Where is the most unexpected place you have thought about kissing me?',
  'What is something you find irresistible about my voice on a late-night call?', 'What is one thing you want me to whisper to you on our next call?',
  'Which of my features do you catch yourself staring at in photos?', 'What is your idea of the perfect kiss?',
  'What is the most romantic fantasy you have imagined for us?', 'If you could plan a secret date night with me, what would you surprise me with?',
  'What is one thing I could do on a video call that would instantly make you blush?', 'What is your favourite memory of us being close?',
  'What outfit of mine do you think about the most?', 'What is the boldest compliment you have ever wanted to give me?',
  'If we were alone together right now, what would you want to do first?', 'What is something flirty you love hearing from me?',
  'What is the most tempting photo of me you have saved?', 'What part of our next reunion are you looking forward to the most?',
  'What is a little tease from me that always gets you?', 'What would you do if I showed up at your door unannounced tonight?',
  'What is the hottest thing I have ever said to you?', 'Describe your perfect goodnight with me in three words.',
  'What is one thing about me that makes your heart race?', 'What is your favourite way I flirt with you?',
  'If I asked you on a mystery date tonight, where would you hope we end up?', 'What is something you want to try with me someday that you have never told me?'
];
const DARES = ['Send me the most flattering selfie you can take right now.', 'Sing me one line of a love song.',
  'Send me a voice note saying three things you like about me.', 'Write me a two-line poem right now.',
  'Do your best impression of me.', 'Text me a pickup line. The cheesier the better.',
  'Send me a photo of something near you that reminds you of me.', 'Blow me a kiss on camera.',
  'Tell me a secret you have never told anyone.', 'Change your phone wallpaper to a photo of us for a day.',
  'Send me a goofy face selfie.', 'Describe our perfect day together in exactly ten words.',
  'Plan our next date in under a minute, out loud.', 'Send me the last photo in your camera roll.',
  'Speak in a fake accent for the next three messages.', 'Do a little dance and send proof.',
  'Write my name in the most creative way you can and send a photo.', 'Tell me your favourite thing about me in a dramatic movie voice.',
  'Let me pick your profile picture for a day.', 'Send me a heart in Our Room ten times in a row.',
  'Hum a song and make me guess it.', 'Show me the cosiest thing in your room.',
  'Draw a picture of us and send it.', 'Give me three compliments without repeating a word.',
  'Read the last thing you searched for out loud.', 'Make a mini toast to us like you are at our wedding.',
  'Send me a photo of your current view.', 'Do ten jumping jacks while saying my name.',
  // more couples prompts (added Dec 2026)
  'Send me a voice note of you saying good morning like a radio host.', 'Sing the chorus of our song, no matter how off-key.',
  'Send me a selfie making your best heart eyes.', 'Write a mini love note and leave it in Our Room for me.',
  'Tell me a joke so bad it makes us both groan.', 'Send me a photo of your outfit right now.',
  'Make up a cute nickname for me and use it for the rest of the day.', 'Send a sticker that describes how you feel about me right now.',
  'Do your best runway walk and send proof.', 'Describe me using only emojis in one message.',
  'Read me your last sent text in a dramatic voice.', 'Show me something in your room that I have never seen.',
  'Draw my portrait in Draw and guess and make me guess who it is.', 'Send me a voice note giving me a pep talk for tomorrow.',
  'Act out how you would greet me at the airport.', 'Text me three things you want to do on our next date.',
  'Send me a photo of your hand making a heart.', 'Recreate one of our old photos as best you can.',
  'Say “I love you” in three different languages.', 'Pin your favourite message from me in our chat.',
  'Send me a GIF that sums up our relationship.', 'Tell me a fun fact I do not know about you.',
  'Do your best impression of a romantic movie hero.', 'Send me a 10-second dance video to any song.',
  'Change your chat nickname to something cute for me for a day.', 'Make me a playlist with five songs that remind you of me.',
  'Write a haiku about missing me.', 'Send me the oldest photo of us you can find.',
  'Give me a tour of your fridge like a cooking show host.', 'Send a heart in Our Room for every year you want to be with me.',
  'Whisper something sweet in a voice note.', 'Tell me what you would pack in a picnic for us.',
  'Pretend you are a news anchor reporting on how cute I am.', 'Plan a pretend vacation for us in exactly one message.',
  'Do your best slow-motion hair flip and send it.', 'Wear something of mine (or something I gave you) and send a photo.',
  'Send me a selfie with your best “thinking of you” face.', 'Name five things you love about me in under 20 seconds.',
  'Leave me a sealed love note that opens tomorrow.', 'Draw a heart on your hand and send a picture.',
  // fresh batch (Dec 2026): funny + spicy, long-distance friendly
  'Send me a voice note of you laughing like an evil villain for ten seconds.', 'Do your best impression of a dinosaur trying to use a phone and send a video.',
  'Text me a dramatic breakup message to a food you secretly love.', 'Send me a selfie as if you just heard the juiciest gossip ever.',
  'Narrate what you are doing right now like a nature documentary.', 'Send me a voice note rapping about your day, freestyle.',
  'Make the most ridiculous face you can and send it as a photo.', 'Pretend to be a customer service agent and apologise for missing me so much. Send a voice note.',
  'Send me a photo of you wearing something on your head that is not a hat.', 'Sing happy birthday to me in opera style, even if it is not my birthday.',
  'Do an impression of me when I am sleepy. Voice note, please.', 'Send me a selfie with your hair in the most chaotic style possible.',
  'Record yourself giving a TED talk about why I am awesome.', 'Text me using only movie quotes for your next three messages.',
  'Send me a video of your best robot dance.', 'Pretend to be a sports commentator and narrate making a snack.',
  'Send me a photo of your best attempt at a moustache using anything you can find.', 'Speak like a pirate for the next five minutes of our call.',
  'Send me a voice note of you beatboxing for ten seconds.', 'Write a one-star review of the distance between us.',
  'Send me a selfie doing your best shocked Pikachu face.', 'Make up a fake commercial for me as a product and send it as a voice note.',
  'Send a photo of your feet in the silliest socks or shoes you own.', 'Act out your reaction when I text you first thing in the morning and send a video.',
  'Send me a voice note of you saying my name in five different celebrity voices.', 'Draw me as a potato in under 30 seconds and send it.',
  'Text me a conspiracy theory about why socks go missing in the dryer.', 'Send me a video of you trying to wink with both eyes.',
  'Pretend you are a tour guide showing off your room and send a voice note.', 'Send me a selfie with the most dramatic soap-opera expression you can manage.',
  'Send me a voice note saying the most flirty thing you can think of, slowly.', 'Send me a selfie with your most irresistible look.',
  'Describe in detail what you would do if I were lying next to you right now.', 'Send me a photo of your best outfit that you know I love.',
  'Whisper my name in a voice note like you really miss me.', 'Text me a bold pickup line you have never used on anyone.',
  'Send me a voice note describing your perfect kiss with me, in detail.', 'Send me a selfie in your cosiest, cutest pyjamas.',
  'Tell me three things you find attractive about me that you have never said out loud.', 'Send me a photo biting your lip or giving me your best flirty look.',
  'Roleplay: send me the first text you would send if we matched on a dating app tonight.', 'Send me a voice note telling me exactly how much you miss my touch.',
  'Write a short, spicy love note and send it to me.', 'Send me a selfie from the angle you think I like best.',
  'Describe your dream romantic night with me from start to finish.', 'Send me a voice note with a flirty goodnight message I will replay.',
  'Tell me, in a voice note, what you would whisper in my ear if I were right there.', 'Send me a photo showing off your best smile with a flirty caption.',
  'Give me a daring compliment that makes me blush.', 'Send me a video blowing me a slow kiss and winking.',
  'Text me what you would wear on our next date night to impress me.', 'Send me a voice note rating how much you want to kiss me right now, and why.',
  'Pretend we are on a late-night call and say something that would make me blush.', 'Send me a selfie lying in bed with a “wish you were here” look.',
  'Describe the first thing you would do when you see me in person again, in detail.', 'Send me a voice note singing a flirty line from a love song just for me.',
  'Tell me your favourite way to be teased by me.', 'Send me a photo of you holding something close like you wish it were me.',
  'Write me a text that starts with “If you were here right now…”', 'Send me a voice note describing how you would plan the most romantic surprise for me.',
  'Send me a selfie with your best “come here” eyes.', 'Tell me one bold thing you would dare me to do on our next video call.',
  'Send me a flirty voice note pretending you are leaving me a secret voicemail.', 'Describe what you love most about cuddling with me.',
  'Send me a text listing three places you want to kiss me when we meet.', 'Send me a slow-motion hair flip or confident walk video, runway style.',
  'Send me a voice note saying “I want you here” in the most convincing way you can.', 'Tell me your favourite memory of us flirting.',
  'Send me a photo of your lips with a kiss print or a heart drawn nearby.', 'Send me a flirty goodnight text in your most charming style.'
];

// Who's most likely to
const LIKELY = ['fall asleep first during a movie', 'cry at a sad movie', 'forget an anniversary', 'get lost with GPS on',
  'eat the last slice of pizza', 'start a conversation with a stranger', 'say "I love you" first in a day',
  'win a dance-off', 'plan a surprise', 'spend too much on a gift', 'laugh at their own joke',
  'adopt a pet on a whim', 'be late to a date', 'send a voice note instead of a text', 'stay up all night gaming',
  'cook dinner from scratch', 'burn the toast', 'get hangry', 'apologise first after an argument',
  'binge an entire show in a weekend', 'take a hundred selfies to get one good one', 'remember tiny details',
  'cry at a wedding', 'become famous', 'talk to animals in a baby voice', 'steal the blankets',
  'text back instantly', 'plan the whole holiday itinerary', 'get scared at a horror movie', 'sing in the shower',
  'fall for a prank', 'be the better driver', 'start a food fight', 'buy matching outfits', 'snore',
  'make the first move', 'beat the other at a video game', 'get distracted by a dog on the street',
  'leave dishes in the sink', 'write a love letter'];

const MEMORY_FACES = ['💗', '🌹', '🍓', '🧸', '🌙', '⭐', '🍫', '💌', '🦋', '🌸', '🐻', '🍒', '🌈', '🍑', '🦄', '🐰'];

module.exports = { WORDS5, DRAW_WORDS, TRIVIA, TRUTHS, DARES, LIKELY, MEMORY_FACES };
