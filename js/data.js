// ============================ items ============================
export const ITEMS = {
  ore: { name: 'Ore', col: '#d08a52', value: 1 },
  ice: { name: 'Ice', col: '#9fe6ff', value: 1 },
  gas: { name: 'Gas', col: '#c7a6ff', value: 1.5 },
  alloy: { name: 'Alloy', col: '#e9eef5', value: 5 },
  fuel: { name: 'Fuel', col: '#ff7ab8', value: 6 },
  parts: { name: 'Parts', col: '#ffd166', value: 18 },
  core: { name: 'Core', col: '#7dffb2', value: 70 },
};
export const ITEM_ORDER = Object.keys(ITEMS);

// ============================ bodies ============================
export const BODY = {
  rock: { name: 'Rock world', res: 'ore', col: '#b5764a', col2: '#5a3622', r: 9, slots: 3 },
  ice: { name: 'Ice world', res: 'ice', col: '#bfefff', col2: '#3e7c99', r: 8, slots: 3 },
  gas: { name: 'Gas giant', res: 'gas', col: '#b493ff', col2: '#4a2f8a', r: 15, slots: 3 },
  moonRock: { name: 'Rock moon', res: 'ore', col: '#a38870', col2: '#4a3a2c', r: 4.5, slots: 2, moon: true },
  moonIce: { name: 'Ice moon', res: 'ice', col: '#d9f6ff', col2: '#5c93aa', r: 4.5, slots: 2, moon: true },
};

// ============================ stations ============================
// rate = cycles per second at level 1
export const MOD = {
  drill: { name: 'Extractor', short: 'EXT', col: '#d08a52', cost: 15, grow: 1.45, time: 2, in: {}, out: null, text: 'Mines whatever this world is made of.' },
  smelter: { name: 'Smelter', short: 'SML', col: '#e9eef5', cost: 40, grow: 1.5, time: 3, in: { ore: 2 }, out: 'alloy', text: '2 ore → 1 alloy' },
  fab: { name: 'Fabricator', short: 'FAB', col: '#ffd166', cost: 260, grow: 1.55, time: 5, in: { alloy: 1, ice: 2 }, out: 'parts', text: '1 alloy + 2 ice → 1 parts', unlock: 4 },
  refinery: { name: 'Refinery', short: 'REF', col: '#ff7ab8', cost: 650, grow: 1.55, time: 3, in: { gas: 2 }, out: 'fuel', text: '2 gas → 1 fuel', unlock: 10 },
  assembler: { name: 'Assembler', short: 'ASM', col: '#7dffb2', cost: 1500, grow: 1.6, time: 6, in: { parts: 2, fuel: 1 }, out: 'core', text: '2 parts + 1 fuel → 1 core', unlock: 13 },
  depot: { name: 'Depot', short: 'DEP', col: '#6fd6ff', cost: 60, grow: 1.6, time: 0, in: {}, out: null, text: 'Triples storage here. Smooths out orbital gaps.' },
  driver: { name: 'Mass Driver', short: 'MDR', col: '#ff9f43', cost: 1800, grow: 1.8, time: 1.5, in: {}, out: null, text: 'Fires goods straight at the sun, from any distance.', schematic: 'driver' },
};
export const MOD_ORDER = ['drill', 'smelter', 'fab', 'refinery', 'assembler', 'depot', 'driver'];
export const modUpCost = (id, lvl) => Math.round(MOD[id].cost * 1.4 * 1.9 ** (lvl - 1));
export const LVL_MUL = 1.6;

// ============================ lanes ============================
export const POD_SPEED = 60;            // map units per second
export const laneCost = (d, n) => Math.round((14 + d * 0.12) * 1.22 ** n);
export const haulerCost = h => Math.round(22 * 1.75 ** (h - 1));
export const BASE_RANGE = 250;
export const STORE = 40;

// ============================ the ring ============================
export const SEGMENTS = 24;
export function segmentNeed(i) {
  if (i < 6) return { item: 'alloy', n: Math.round(20 * 1.3 ** i) };
  if (i < 14) return { item: 'parts', n: Math.round(12 * 1.26 ** (i - 6)) };
  return { item: 'core', n: Math.round(5 * 1.22 ** (i - 14)) };
}
export const SEG_BONUS = 0.05; // +5% station speed per finished segment

// ============================ stars ============================
export const STARS = {
  yellow: { name: 'Yellow star', col: '#ffd27a', glow: '255,196,90', orbit: 1, rich: 1, text: 'A steady, ordinary sun.' },
  red: { name: 'Red dwarf', col: '#ff7a5a', glow: '255,90,60', orbit: 0.5, rich: 0.9, tight: 0.78, text: 'Slow orbits, cramped system. Alignments last, and so do gaps.' },
  blue: { name: 'Blue giant', col: '#8fd3ff', glow: '110,190,255', orbit: 1.7, rich: 1.5, wide: 1.15, text: 'Fast orbits, rich worlds. Lanes stretch and snap constantly.' },
  pulsar: { name: 'Pulsar', col: '#e6f0ff', glow: '200,220,255', orbit: 1, rich: 1.2, beam: true, text: 'A sweeping beam cuts every lane it crosses.' },
};

// ============================ schematics (permanent) ============================
export const SCHEMATICS = {
  pods: { name: 'Bigger Pods', max: 3, cost: l => 3 + l * 3, text: '+1 item per pod on every lane.' },
  tether: { name: 'Long Tethers', max: 3, cost: l => 3 + l * 3, text: '+20% lane range.' },
  drills: { name: 'Deep Drills', max: 4, cost: l => 2 + l * 3, text: 'Extractors work 25% faster.' },
  capital: { name: 'Seed Capital', max: 3, cost: l => 2 + l * 2, text: 'Start each system with +150 credits.' },
  storage: { name: 'Deep Storage', max: 3, cost: l => 2 + l * 2, text: '+50% storage on every world.' },
  driver: { name: 'Mass Driver', max: 1, cost: () => 8, text: 'Unlocks the Mass Driver station.' },
  prefab: { name: 'Prefab Kits', max: 1, cost: () => 6, text: 'The Fabricator is unlocked from the start.' },
};

// ============================ names ============================
export const NAMES = ['Cinder', 'Vesk', 'Halo', 'Mirr', 'Tessaly', 'Orun', 'Kaddo', 'Ysolde', 'Brine', 'Pallas', 'Quorra', 'Neth', 'Sabre', 'Ulm', 'Ferro', 'Gale', 'Rime', 'Corvo', 'Ashk', 'Drift', 'Lumen', 'Talon', 'Wisp', 'Ember', 'Hollow', 'Iko', 'Juniper', 'Marrow', 'Nadir', 'Opal', 'Pyre', 'Shoal', 'Vigil', 'Zephyr'];
export const STAR_NAMES = ['Aurel', 'Kestrel', 'Morrow', 'Sabik', 'Tarazed', 'Vela', 'Wezen', 'Alnair', 'Castor', 'Deneb', 'Electra', 'Fomal', 'Izar', 'Lesath', 'Mirach', 'Nunki', 'Rana', 'Sheliak'];
