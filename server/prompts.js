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

// Truth or dare: sweet and flirty, nothing explicit, works over a call or text.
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
  'Rate how much you miss me right now from 1 to 10. Be honest.', 'What is the most jealous you have ever felt?'];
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
  'Send me a photo of your current view.', 'Do ten jumping jacks while saying my name.'];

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
