// The Gilded Menagerie — card catalogue. Every name, creature and trick here is
// original to this game. Factions: thorn (verdant beasts), quartz (crystal
// spirits), brass (clockwork animals), velvet (theatre creatures).
//
// Keywords:
//   guard  — rivals must attack this creature before your keeper or others
//   aegis  — a shield that absorbs the first damage this creature takes
//   venom  — creatures it wounds take 1 more damage at their keeper's turn
//   daze   — on play, an enemy creature is dazed and cannot attack next turn
//   draw   — on play, draw a card
//   surge  — on play, gain 1 energy this turn
//   mend   — on play, your keeper heals
// Tricks are one-shot cards resolved the moment they are played.

export const FACTIONS = {
  thorn:  { label: 'Thorn',  main: '#3f9e57', dark: '#1d5c31', light: '#b7e6c2', ink: '#0e2f1a' },
  quartz: { label: 'Quartz', main: '#9a5fd0', dark: '#5b2f8f', light: '#e3ccff', ink: '#2c1450' },
  brass:  { label: 'Brass',  main: '#d99a2b', dark: '#8a5a12', light: '#ffe3a3', ink: '#3d2703' },
  velvet: { label: 'Velvet', main: '#c94f7c', dark: '#7d2447', light: '#ffc7da', ink: '#3d0f22' },
};

// kind selects the procedural portrait painter in main.js.
export const CARDS = [
  // ---- Thorn ----
  { id:'bramble-cub',    name:'Bramble Cub',       faction:'thorn',  cost:1, atk:2, hp:2, rarity:'common',   kind:'cub',     kw:[],               text:'A cub rolled in blackberry canes. It bites first and naps after.' },
  { id:'mossback',       name:'Mossback Tortoise', faction:'thorn',  cost:2, atk:1, hp:5, rarity:'common',   kind:'tortoise',kw:['guard'],        text:'Guard. A whole garden rides on its back, unbothered.' },
  { id:'thornvine',      name:'Thornvine Sprite',  faction:'thorn',  cost:2, atk:3, hp:2, rarity:'common',   kind:'sprite',  kw:['venom'],        text:'Venom. Its thorns remember every hand that grabbed them.' },
  { id:'pollen-dancer',  name:'Pollen Dancer',     faction:'thorn',  cost:3, atk:3, hp:3, rarity:'rare',     kind:'moth',    kw:['mend'],         text:'Mend 3. Where she dances, old wounds close like flowers at dusk.' },
  { id:'razor-fern',     name:'Razor Fern',        faction:'thorn',  cost:3, atk:4, hp:3, rarity:'rare',     kind:'fern',    kw:['venom'],        text:'Venom. Do not stroke the fronds. The sign is there for a reason.' },
  { id:'briarhart',      name:'Elder Briarhart',   faction:'thorn',  cost:5, atk:5, hp:7, rarity:'epic',     kind:'stag',    kw:['guard','aegis'],text:'Guard, Aegis. The first keeper planted him; he has guarded every one since.' },
  // ---- Quartz ----
  { id:'amethyst-moth',  name:'Amethyst Moth',     faction:'quartz', cost:1, atk:2, hp:1, rarity:'common',   kind:'moth',    kw:['draw'],         text:'Draw a card. It reads fortunes in the dust of its own wings.' },
  { id:'crystal-crab',   name:'Crystal Crab',      faction:'quartz', cost:2, atk:2, hp:4, rarity:'common',   kind:'crab',    kw:['aegis'],        text:'Aegis. It pinches in perfect, faceted arcs.' },
  { id:'ticket-bat',     name:'Ticket Bat',        faction:'brass',  cost:2, atk:2, hp:2, rarity:'common',   kind:'bat',     kw:['draw'],         text:'Draw a card. Admission for one, payable in secrets.' },
  { id:'prism-fox',      name:'Prism Fox',         faction:'quartz', cost:3, atk:4, hp:3, rarity:'rare',     kind:'fox',     kw:[],               text:'Seven tails, seven colours, one very smug expression.' },
  { id:'starling-oracle',name:'Starling Oracle',   faction:'quartz', cost:3, atk:2, hp:4, rarity:'rare',     kind:'bird',    kw:['draw'],         text:'Draw a card. She has seen your next hand. She approves.' },
  { id:'shard-serpent',  name:'Shard Serpent',     faction:'quartz', cost:4, atk:5, hp:4, rarity:'rare',     kind:'serpent', kw:['venom'],        text:'Venom. A ribbon of broken mirrors with opinions.' },
  { id:'geode-golem',    name:'Geode Golem',       faction:'quartz', cost:6, atk:6, hp:8, rarity:'epic',     kind:'golem',   kw:['aegis'],        text:'Aegis. Crack him open and the inside is all stars.' },
  // ---- Brass ----
  { id:'clockwork-beetle',name:'Clockwork Beetle', faction:'brass',  cost:1, atk:1, hp:3, rarity:'common',   kind:'beetle',  kw:['aegis'],        text:'Aegis. Wound every morning; grumbles every evening.' },
  { id:'boiler-badger',  name:'Boiler Badger',     faction:'brass',  cost:2, atk:3, hp:3, rarity:'common',   kind:'badger',  kw:[],               text:'Runs on steam and stubbornness, in that order.' },
  { id:'gilded-peacock', name:'Gilded Peacock',    faction:'brass',  cost:3, atk:3, hp:5, rarity:'rare',     kind:'peacock', kw:['surge'],        text:'Surge. Every feather is a coin someone once wished on.' },
  { id:'rivet-rhino',    name:'Rivet Rhino',       faction:'brass',  cost:5, atk:6, hp:6, rarity:'rare',     kind:'rhino',   kw:['guard'],        text:'Guard. The rivets are decorative. The rhino is not.' },
  { id:'orrery-beast',   name:'Grand Orrery Beast',faction:'brass',  cost:7, atk:8, hp:8, rarity:'legendary',kind:'orrery', kw:['aegis'],        text:'Aegis. Planets orbit its antlers. It has never once been late.' },
  // ---- Velvet ----
  { id:'velvet-mole',    name:'Velvet Mole',       faction:'velvet', cost:1, atk:2, hp:2, rarity:'common',   kind:'mole',    kw:[],               text:'Digs tunnels under the stage and sells the maps.' },
  { id:'masked-ferret',  name:'Masked Ferret',     faction:'velvet', cost:2, atk:3, hp:2, rarity:'common',   kind:'ferret',  kw:['daze'],         text:'Daze. Nobody has seen his face. Several have seen his grin.' },
  { id:'stagehand-spider',name:'Stagehand Spider', faction:'velvet', cost:2, atk:2, hp:3, rarity:'common',   kind:'spider',  kw:['venom'],        text:'Venom. Works the ropes, the lights, and occasionally the audience.' },
  { id:'opera-owl',      name:'Opera Owl',         faction:'velvet', cost:3, atk:3, hp:4, rarity:'rare',     kind:'owl',     kw:['draw'],         text:'Draw a card. Her aria has three acts and no survivors.' },
  { id:'curtain-panther',name:'Curtain Panther',   faction:'velvet', cost:4, atk:5, hp:5, rarity:'rare',     kind:'panther', kw:[],               text:'It waits in the wings. It is always, somehow, already on stage.' },
  { id:'duchess-moths',  name:'Duchess of Moths',  faction:'velvet', cost:6, atk:6, hp:7, rarity:'legendary',kind:'duchess', kw:['mend'],         text:'Mend 4. Her court eats only the finest evening wear.' },
  // ---- Tricks ----
  { id:'gilded-ticket',  name:'Gilded Ticket',     faction:'brass',  cost:1, atk:0, hp:0, rarity:'common',   kind:'ticket',  kw:[], trick:'ticket',  text:'Trick: draw a card and gain 1 energy.' },
  { id:'velvet-spotlight',name:'Velvet Spotlight', faction:'velvet', cost:2, atk:0, hp:0, rarity:'common',   kind:'spot',    kw:[], trick:'spot',    text:'Trick: deal 3 damage to the strongest enemy creature (or the rival keeper).' },
  { id:'thorn-lash',     name:'Thorn Lash',        faction:'thorn',  cost:2, atk:0, hp:0, rarity:'common',   kind:'lash',    kw:[], trick:'lash',    text:'Trick: deal 2 damage to every enemy creature.' },
  { id:'quartz-chime',   name:'Quartz Chime',      faction:'quartz', cost:3, atk:0, hp:0, rarity:'rare',     kind:'chime',   kw:[], trick:'chime',   text:'Trick: heal your keeper 6 and draw a card.' },
  { id:'brass-fanfare',  name:'Brass Fanfare',     faction:'brass',  cost:3, atk:0, hp:0, rarity:'rare',     kind:'fanfare', kw:[], trick:'fanfare', text:'Trick: your creatures gain +1 attack and +1 health.' },
  { id:'grand-finale',   name:'The Grand Finale',  faction:'velvet', cost:6, atk:0, hp:0, rarity:'epic',     kind:'finale',  kw:[], trick:'finale',  text:'Trick: deal 4 damage to every enemy creature and 2 to the rival keeper.' },
];

export const CARD_BY_ID = Object.fromEntries(CARDS.map((c) => [c.id, c]));

// The starting deck recipe: 26 cards, both keepers begin from the same
// menagerie stock and diverge through the between-round draft.
export const DECK_RECIPE = [
  'bramble-cub', 'bramble-cub', 'mossback', 'thornvine', 'pollen-dancer', 'razor-fern',
  'amethyst-moth', 'crystal-crab', 'prism-fox', 'starling-oracle', 'shard-serpent',
  'clockwork-beetle', 'boiler-badger', 'ticket-bat', 'gilded-peacock', 'rivet-rhino',
  'velvet-mole', 'masked-ferret', 'stagehand-spider', 'opera-owl', 'curtain-panther',
  'gilded-ticket', 'velvet-spotlight', 'thorn-lash', 'quartz-chime', 'brass-fanfare',
];
