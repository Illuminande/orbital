// ORBITAL v3: the Hub. Every world uplinks to one shared stockpile; every factory draws from it.

// ============================ items ============================
export const ITEMS = {
  ore: { name: 'Ore', col: '#d08a52', value: 1 },
  ice: { name: 'Ice', col: '#9fe6ff', value: 1 },
  gas: { name: 'Gas', col: '#c7a6ff', value: 1.5 },
  crystal: { name: 'Crystal', col: '#7ff0e0', value: 2 },
  plasma: { name: 'Plasma', col: '#ff5a2a', value: 2.5 },
  alloy: { name: 'Alloy', col: '#e9eef5', value: 5 },
  fuel: { name: 'Fuel', col: '#ff7ab8', value: 6 },
  parts: { name: 'Parts', col: '#ffd166', value: 18 },
  chip: { name: 'Chip', col: '#5ab0ff', value: 40 },
  core: { name: 'Core', col: '#7dffb2', value: 110 },
  drive: { name: 'Drive', col: '#ff9f43', value: 300 },
  lattice: { name: 'Lattice', col: '#f4f0ff', value: 1200 },
};
export const ITEM_ORDER = Object.keys(ITEMS);
export const RAW = ['ore', 'ice', 'gas', 'crystal', 'plasma'];

// ============================ worlds ============================
export const BODY = {
  rock: { name: 'Rock world', res: 'ore', col: '#b5764a', col2: '#5a3622', r: 9 },
  ice: { name: 'Ice world', res: 'ice', col: '#bfefff', col2: '#3e7c99', r: 8 },
  gas: { name: 'Gas giant', res: 'gas', col: '#b493ff', col2: '#4a2f8a', r: 15 },
  crystal: { name: 'Crystal world', res: 'crystal', col: '#9ff6ea', col2: '#1d6a66', r: 8 },
  molten: { name: 'Molten world', res: 'plasma', col: '#ff8a4a', col2: '#6a1a08', r: 9 },
  moonRock: { name: 'Rock moon', res: 'ore', col: '#a38870', col2: '#4a3a2c', r: 4.5, moon: true },
  moonIce: { name: 'Ice moon', res: 'ice', col: '#d9f6ff', col2: '#5c93aa', r: 4.5, moon: true },
};
export const EXTRACT = 0.5;          // items/s at level 1
export const EX_MUL = 1.5;           // per extractor level
export const UPLINK = 1.0;           // items/s at level 1, at the reference distance
export const UP_MUL = 1.5;           // per uplink level
export const REF_DIST = 120;         // full bandwidth at this distance; less further out
export const BUFFER = 40;            // world buffer at level 1, doubles per level
export const sysScale = i => 22 ** i; // later systems cost more to develop
export const claimCost = (si, n) => Math.round(15 * sysScale(si) * 1.8 ** n); // n = worlds already claimed in that system
export const exCost = (si, l) => Math.round(10 * sysScale(si) * 1.75 ** (l - 1));
export const upCost = (si, l) => Math.round(12 * sysScale(si) * 1.7 ** (l - 1));
export const bufCost = (si, l) => Math.round(20 * sysScale(si) * 2.2 ** (l - 1));

// ============================ the Hub ============================
export const RECIPES = {
  smelter: { name: 'Smelter', short: 'SML', in: { ore: 2 }, out: 'alloy', time: 3, cost: 40 },
  refinery: { name: 'Refinery', short: 'REF', in: { gas: 2 }, out: 'fuel', time: 3, cost: 120, res: 'refinery' },
  fab: { name: 'Fabricator', short: 'FAB', in: { alloy: 1, ice: 2 }, out: 'parts', time: 5, cost: 300, res: 'fab' },
  etcher: { name: 'Etcher', short: 'ETC', in: { crystal: 2, alloy: 1 }, out: 'chip', time: 5, cost: 2500, res: 'etcher' },
  assembler: { name: 'Assembler', short: 'ASM', in: { parts: 2, fuel: 1 }, out: 'core', time: 6, cost: 1800, res: 'assembler' },
  forge: { name: 'Drive Forge', short: 'FRG', in: { plasma: 2, core: 1 }, out: 'drive', time: 7, cost: 15000, res: 'forge' },
  loom: { name: 'Lattice Loom', short: 'LOM', in: { chip: 2, drive: 1 }, out: 'lattice', time: 9, cost: 90000, res: 'loom' },
};
export const RECIPE_ORDER = Object.keys(RECIPES);
export const FAC_MUL = 1.5;
export const facCost = (id, n) => Math.round(RECIPES[id].cost * 1.5 ** n);     // n = factories of that recipe
export const facUpCost = (id, l) => Math.round(RECIPES[id].cost * 1.2 * 1.8 ** (l - 1));
export const START_BAYS = 3;
export const bayCost = b => Math.round(150 * 3 ** (b - START_BAYS));
export const storeCap = l => Math.round(150 * 1.8 ** (l - 1));
export const storeCost = l => Math.round(60 * 2.3 ** (l - 1));
export const portRate = l => 2 * 1.45 ** (l - 1);       // crates per second
export const portCost = l => Math.round(30 * 2.1 ** (l - 1));

// ============================ research ============================
export const RESEARCH = {
  refinery: { name: 'Refinery', cost: 3, text: 'Hub recipe: 2 gas → 1 fuel.' },
  fab: { name: 'Fabricator', cost: 5, text: 'Hub recipe: 1 alloy + 2 ice → 1 parts.' },
  charts: { name: 'Star Charts', cost: 6, text: 'Chart new star systems. Their worlds uplink to the same Hub.' },
  relay: { name: 'Long-range Uplinks', cost: 8, text: 'Uplinks keep full bandwidth out to 170 instead of 120.' },
  bulk: { name: 'Bulk Crates', cost: 10, text: 'Every crate the port ships holds 2 items.' },
  drills1: { name: 'Deep Drills I', cost: 8, text: 'Extractors work 25% faster.' },
  assembler: { name: 'Assembler', cost: 12, req: ['fab', 'refinery'], text: 'Hub recipe: 2 parts + 1 fuel → 1 core.' },
  etcher: { name: 'Etcher', cost: 12, req: ['charts'], text: 'Hub recipe: 2 crystal + 1 alloy → 1 chip. Crystal comes from white dwarfs and pulsars.' },
  bays: { name: 'Hub Expansion', cost: 15, text: '+2 factory bays.' },
  brokers: { name: 'Order Brokers', cost: 18, req: ['bulk'], text: 'A 4th order on the board, and orders pay 25% more.' },
  drills2: { name: 'Deep Drills II', cost: 24, req: ['drills1'], text: 'Extractors work another 25% faster.' },
  shield: { name: 'Flare Shielding', cost: 22, req: ['charts'], text: 'Flares and pulsar beams cut uplinks for half as long.' },
  forge: { name: 'Drive Forge', cost: 30, req: ['assembler'], text: 'Hub recipe: 2 plasma + 1 core → 1 drive. Plasma comes from blue giants and pulsars.' },
  relay2: { name: 'Deep-space Relays', cost: 40, req: ['relay'], text: 'Uplinks keep full bandwidth out to 230.' },
  loom: { name: 'Lattice Loom', cost: 70, req: ['forge', 'etcher'], text: 'Hub recipe: 2 chips + 1 drive → 1 lattice.' },
  drills3: { name: 'Deep Drills III', cost: 80, req: ['drills2'], text: 'Extractors work another 25% faster.' },
  bays2: { name: 'Hub Expansion II', cost: 90, req: ['bays'], text: '+3 factory bays.' },
  // repeatable: each level costs more
  tune: { name: 'Uplink Tuning', cost: 20, rep: true, req: ['relay'], text: '+15% uplink bandwidth per level.' },
  overclock: { name: 'Factory Overclock', cost: 25, rep: true, req: ['assembler'], text: '+15% factory speed per level.' },
  trade: { name: 'Trade Licences', cost: 30, rep: true, req: ['brokers'], text: '+10% on everything the port sells per level.' },
};
export const resCost = (id, lvl) => Math.round(RESEARCH[id].cost * (RESEARCH[id].rep ? 1.6 ** lvl : 1));
export const RESEARCH_ORDER = Object.keys(RESEARCH);

// ============================ stars & quirks ============================
export const STARS = {
  yellow: { name: 'Yellow star', col: '#ffd27a', glow: '255,196,90', orbit: 1, pool: ['rock', 'ice', 'gas'], text: 'Rock, ice and gas.' },
  red: { name: 'Red dwarf', col: '#ff7a5a', glow: '255,90,60', orbit: 0.55, tight: 0.78, pool: ['rock', 'rock', 'ice', 'gas'], text: 'Slow orbits, a cramped system, lots of rock.' },
  blue: { name: 'Blue giant', col: '#8fd3ff', glow: '110,190,255', orbit: 1.6, wide: 1.12, pool: ['molten', 'rock', 'gas'], text: 'Fast orbits. Molten worlds give plasma.' },
  white: { name: 'White dwarf', col: '#e9fbff', glow: '190,240,255', orbit: 1.2, pool: ['crystal', 'ice', 'crystal', 'gas'], text: 'Crystal worlds and ice. No rock.' },
  pulsar: { name: 'Pulsar', col: '#e6f0ff', glow: '200,220,255', orbit: 1, beam: true, pool: ['rock', 'crystal', 'molten'], text: 'A sweeping beam cuts any uplink it crosses.' },
};
export const QUIRKS = {
  none: { name: 'Ordinary', text: 'Nothing unusual.' },
  rich: { name: 'Rich veins', text: 'Extractors here work 50% faster.', ex: 1.5 },
  tight: { name: 'Tight orbits', text: 'Every world sits closer to the Hub.', dist: 0.75 },
  flares: { name: 'Flare star', text: 'Every few minutes a flare knocks all uplinks out for a while. Extractors here work 30% faster.', ex: 1.3, flare: true },
  whirl: { name: 'Whirling', text: 'Orbits spin twice as fast: bandwidth surges and fades quickly.', spin: 2 },
  sprawl: { name: 'Sprawling', text: 'One extra world, but everything is further out.', dist: 1.3, extra: 1 },
  moons: { name: 'Moon-rich', text: 'Many more moons to claim.', moons: 2 },
};
export const FLARE_EVERY = 150, FLARE_LEN = 16;
export const chartCost = n => Math.round(2500 * 9 ** (n - 1)); // n = systems owned

// ============================ the Beacon (endless project) ============================
const BEACON_EARLY = [['alloy', 150], ['fuel', 150], ['parts', 120], ['core', 60], ['chip', 80], ['drive', 40], ['lattice', 12]];
export function beaconNeed(i) {
  if (i < BEACON_EARLY.length) { const [item, n] = BEACON_EARLY[i]; return { item, n }; }
  const k = i - BEACON_EARLY.length, cyc = ['core', 'drive', 'lattice'][k % 3], base = { core: 300, drive: 150, lattice: 20 }[cyc];
  return { item: cyc, n: Math.round(base * 1.32 ** k) };
}
export const BEACON_BONUS = 0.15; // +15% to every extractor and factory per stage

// ============================ orders ============================
export const ORDER_SLOTS = 3;
export const ORDER_GAP = [40, 90];   // seconds before an empty slot gets a new order
export const ORDER_TIME = [300, 600];

// ============================ names ============================
export const NAMES = ['Cinder', 'Vesk', 'Halo', 'Mirr', 'Tessaly', 'Orun', 'Kaddo', 'Ysolde', 'Brine', 'Pallas', 'Quorra', 'Neth', 'Sabre', 'Ulm', 'Ferro', 'Gale', 'Rime', 'Corvo', 'Ashk', 'Drift', 'Lumen', 'Talon', 'Wisp', 'Ember', 'Hollow', 'Iko', 'Juniper', 'Marrow', 'Nadir', 'Opal', 'Pyre', 'Shoal', 'Vigil', 'Zephyr'];
export const STAR_NAMES = ['Aurel', 'Kestrel', 'Morrow', 'Sabik', 'Tarazed', 'Vela', 'Wezen', 'Alnair', 'Castor', 'Deneb', 'Electra', 'Fomal', 'Izar', 'Lesath', 'Mirach', 'Nunki', 'Rana', 'Sheliak'];
export const CLIENTS = ['Ferrous Guild', 'Halo Shipyards', 'Vesk Colony', 'The Drift Fleet', 'Orun Station', 'Pallas Works', 'Neth Freeport', 'Kaddo Mining Co.', 'Brine Habitat', 'Corvo Arms'];
