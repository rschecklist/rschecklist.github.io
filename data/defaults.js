// The first versioned catalog. Its IDs seed profiles saved before seenBuiltinIds.
const INITIAL_DEFAULTS = {
  daily: [
    {
      builtinId: "nemi-forest",
      presets: ["main", "ironman"],
      name: "Nemi Forest",
      url: "https://www.reddit.com/r/NemiForest/new/",
    },
    {
      builtinId: "sinkholes",
      presets: [],
      name: "Sinkholes",
      note: "Two entries per day. Log out after 00:00 UTC for the reset.",
    },
    {
      builtinId: "runesphere",
      presets: [],
      name: "Runesphere",
    },
    {
      builtinId: "invention-machine",
      presets: ["main", "ironman"],
      name: "Invention Machine",
    },
    {
      builtinId: "archaeology-research",
      presets: ["main", "ironman"],
      name: "Archaeology Research",
    },
    {
      builtinId: "soul-obelisk-corrupted-scarabs",
      presets: ["main", "ironman"],
      name: "Soul Obelisk / Corrupted Scarabs",
    },
    {
      builtinId: "big-chinchompa",
      presets: ["ironman"],
      name: "Big Chinchompa",
      note: "Two entries per day.",
    },
    {
      builtinId: "fixate-charges",
      presets: ["main", "ironman"],
      name: "Fixate Charges",
      note: "Three free casts per day. Log out after 00:00 UTC for the reset.",
    },
    {
      builtinId: "arc-contracts",
      presets: ["ironman"],
      name: "Arc Contracts",
    },
    {
      builtinId: "rapid-growth",
      presets: ["main", "ironman"],
      name: "Rapid Growth",
    },
    {
      builtinId: "book-of-char",
      presets: ["ironman"],
      name: "Book of Char",
    },
    {
      builtinId: "bakriminel-bolts",
      presets: ["ironman"],
      name: "Bakriminel Bolts",
    },
    {
      builtinId: "player-owned-ports",
      presets: ["main", "ironman"],
      name: "Player-owned Ports",
    },
    {
      builtinId: "player-owned-farm",
      presets: ["main", "ironman"],
      name: "Player-owned Farm",
    },
    { builtinId: "herb-run", presets: ["main", "ironman"], name: "Herb Run" },
    {
      builtinId: "supply-run",
      presets: [],
      name: "Supply Run",

      note: "Runs at 00:05 and 12:05 UTC. Up to 10 supplies per day.",
    },
    {
      builtinId: "assist-system",
      presets: [],
      name: "Assist System",

      note: "30,000 XP cap per 24 hours.",
    },
    {
      builtinId: "wild-jade-vine",
      presets: [],
      name: "Wild Jade Vine",

      note: "Growth time varies. The usual waits are 15 hours for slaying and 12 for pruning.",
    },
    {
      builtinId: "trinks-tasks",
      presets: [],
      name: "Trinks' Tasks",

      note: "Earn 45 Mazcab reputation.",
    },
    {
      builtinId: "heart-of-gielinor-bounties",
      presets: ["main"],
      name: "Heart of Gielinor Bounties",

      note: "Up to five bounties stack.",
    },
    {
      builtinId: "explorers-ring-low-level-alchemy",
      presets: [],
      name: "Explorer's Ring Low Level Alchemy",

      note: "30 casts with Explorer's ring 2 or higher.",
    },
    {
      builtinId: "explorers-ring-high-level-alchemy-and-superheat-item",
      presets: [],
      name: "Explorer's Ring High Level Alchemy and Superheat Item",

      note: "15 High Level Alchemy casts and 27 Superheat Item casts with Explorer's ring 4.",
    },
    {
      builtinId: "lumbridge-cooks-food-hamper",
      presets: [],
      name: "Lumbridge Cook's Food Hamper",

      note: "Requires the Hard Lumbridge achievements.",
    },
    {
      builtinId: "bag-of-lost-items",
      presets: [],
      name: "Bag of Lost Items",

      note: "Claim from any rug merchant after the Easy Desert achievements.",
    },
    {
      builtinId: "desert-amulet-molten-glass",
      presets: ["ironman"],
      name: "Desert Amulet Molten Glass",

      note: "Convert soda ash in the Desert. Daily limit is 50, 100 or 150 with Desert amulet 2, 3 or 4.",
    },
    {
      builtinId: "rosies-free-supplies",
      presets: [],
      name: "Rosie's Free Supplies",

      note: "Five supplies for Uncharted Isles voyages.",
    },
    {
      builtinId: "claimed-uncharted-isle-resources",
      presets: [],
      name: "Claimed Uncharted Isle Resources",

      note: "Requires Flag Fall.",
    },
    {
      builtinId: "wythiens-motherlode-shard-exchange",
      presets: [],
      name: "Wythien's Motherlode Shard Exchange",

      note: "Exchange 10 crystal motherlode shards.",
    },
    {
      builtinId: "robins-bonemeal-exchange",
      presets: ["ironman"],
      name: "Robin's Bonemeal Exchange",

      note: "Exchange 13, 26 or 39 bones with Morytania legs 2, 3 or 4.",
    },
    {
      builtinId: "razmires-olive-oil",
      presets: [],
      name: "Razmire's Olive Oil",

      note: "About 24 hours for a restock.",
    },
  ],
  weekly: [
    {
      builtinId: "reaper-tasks",
      presets: ["main", "ironman"],
      name: "Reaper Tasks",
      note: "Seven-day interval. Tasks can be rerolled with Slayer points.",
    },
    {
      builtinId: "thalmunds-wares",
      presets: ["main", "ironman"],
      name: "Thalmund’s Wares",
      availableDays: [3],
      editable: false,
      note: "Wednesday only.",
    },
    { builtinId: "meg", presets: ["main"], name: "Meg" },
    {
      builtinId: "tears-of-guthix",
      presets: ["main", "ironman"],
      name: "Tears of Guthix",
    },
    {
      builtinId: "herby-werby",
      presets: ["main", "ironman"],
      name: "Herby Werby",
    },
    {
      builtinId: "penguin-hide-and-seek",
      presets: ["main", "ironman"],
      name: "Penguin Hide and Seek",
      url: "https://world60pengs.com/",
    },
    { builtinId: "agoroth", presets: [], name: "Agoroth" },
    {
      builtinId: "miscellania",
      presets: ["main", "ironman"],
      name: "Miscellania",
      note: "Daily production ticks at the time you completed Throne of Miscellania or Royal Trouble.",
    },
    {
      builtinId: "fort-forinthry-bonus-xp",
      presets: ["main", "ironman"],
      name: "Fort Forinthry Bonus XP",
    },
    {
      builtinId: "soul-supplies",
      presets: ["ironman"],
      name: "Soul Supplies",
    },
    {
      builtinId: "broad-arrowheads",
      presets: ["ironman"],
      name: "Broad Arrowheads",
    },
    {
      builtinId: "rune-shop-run",
      presets: ["ironman"],
      name: "Rune Shop Run",
    },
    {
      builtinId: "balthazar-beauregards-big-top-bonanza",
      presets: [],
      name: "Balthazar Beauregard's Big Top Bonanza",
    },
    {
      builtinId: "advance-time",
      presets: [],
      name: "Advance Time",
    },
    {
      builtinId: "dream-of-iaia",
      presets: ["main", "ironman"],
      name: "Dream Of Iaia",
    },
    {
      builtinId: "ooglog-food-shop",
      presets: [],
      name: "Oo'glog Food Shop",
      note: "Buy raw rabbit, raw bird and raw beef packs. Seven days for full stock.",
    },
    {
      builtinId: "herblore-shop-run",
      presets: ["ironman"],
      name: "Herblore Shop run",
      note: "Vials of Water + Herblore Secondaries",
    },
    {
      builtinId: "skeletal-horror",
      presets: [],
      name: "Skeletal Horror",
    },
    {
      builtinId: "hanky-points",
      presets: [],
      name: "Hanky Points",
    },
    {
      builtinId: "clan-citadel-cap",
      presets: ["main"],
      name: "Clan Citadel Cap",

      note: "Resets with your clan's citadel build tick.",
    },
    {
      builtinId: "familiarisation",
      presets: [],
      name: "Familiarisation",
    },
    {
      builtinId: "a-barmaids-tip",
      presets: [],
      name: "A Barmaid's Tip",

      note: "Thursday only at the player-owned port.",
    },
    {
      builtinId: "broken-home-replay",
      presets: [],
      name: "Broken Home Replay",
    },
    {
      builtinId: "sliskes-endgame-replay",
      presets: [],
      name: "Sliske's Endgame Replay",
    },
    {
      builtinId: "rush-of-blood",
      presets: [],
      name: "Rush of Blood",
    },
    {
      builtinId: "dimension-of-disaster-replay",
      presets: [],
      name: "Dimension of Disaster Replay",
    },
    {
      builtinId: "shattered-worlds-weekly-challenge",
      presets: [],
      name: "Shattered Worlds Weekly Challenge",
    },
    {
      builtinId: "memory-of-nomad",
      presets: [],
      name: "Memory of Nomad",
    },
    {
      builtinId: "champions-challenge-rematches",
      presets: [],
      name: "Champion's Challenge Rematches",

      note: "Only previously defeated champions can be fought again.",
    },
    {
      builtinId: "wisps-of-the-grove",
      presets: [],
      name: "Wisps of the Grove",
    },
    {
      builtinId: "water-filtration",
      presets: ["ironman"],
      name: "Water Filtration",
      note: "Adds an item every 6 to 30 hours, up to 40 items.",
    },
    {
      builtinId: "weird-old-mans-potato-cacti",
      presets: [],
      name: "Weird Old Man's Potato Cacti",
    },
    {
      builtinId: "dell-montis-pineapples",
      presets: [],
      name: "Dell Monti's Pineapples",
    },
    {
      builtinId: "dell-montis-cooking-apples",
      presets: [],
      name: "Dell Monti's Cooking Apples",
    },
    {
      builtinId: "geoffreys-flax",
      presets: [],
      name: "Geoffrey's Flax",
    },
    {
      builtinId: "wizard-crompertys-pure-essence",
      presets: [],
      name: "Wizard Cromperty's Pure Essence",
    },
    {
      builtinId: "berts-buckets-of-sand",
      presets: [],
      name: "Bert's Buckets of Sand",

      note: "Delivered to your bank.",
    },
    {
      builtinId: "razmires-free-planks",
      presets: [],
      name: "Razmire's Free Planks",
    },
    {
      builtinId: "aquarium-decorations",
      presets: [],
      name: "Aquarium Decorations",
    },
    {
      builtinId: "coedens-logs",
      presets: [],
      name: "Coeden's Logs",
    },
    {
      builtinId: "eli-bacons-rewards",
      presets: [],
      name: "Eli Bacon's Rewards",

      note: "Choose raw bacon or pig familiar pouches.",
    },
    {
      builtinId: "contraband-yak-produce",
      presets: [],
      name: "Contraband Yak Produce",

      note: "Buy yak-hide packs. Seven days for full stock.",
    },
    {
      builtinId: "arheins-store",
      presets: [],
      name: "Arhein's Store",

      note: "Buy seaweed and pineapples. Seven days for full stock.",
    },
    {
      builtinId: "oblis-general-store",
      presets: [],
      name: "Obli's General Store",

      note: "Buy vial of water packs. Seven days for full stock.",
    },
    {
      builtinId: "culinaromancers-chest",
      presets: [],
      name: "Culinaromancer's Chest",

      note: "Seven days for full stock.",
    },
    {
      builtinId: "razmire-builders-merchants",
      presets: [],
      name: "Razmire Builders' Merchants",

      note: "Buy limestone, limestone bricks and planks. Seven days for full stock.",
    },
    {
      builtinId: "black-marketeer",
      presets: [],
      name: "Black Marketeer",

      note: "Buy resources at the player-owned port.",
    },
  ],
  monthly: [
    {
      builtinId: "giant-oyster",
      presets: ["main", "ironman"],
      name: "Giant Oyster",
    },
    {
      builtinId: "god-statues",
      presets: ["main", "ironman"],
      name: "God Statues",
    },
    {
      builtinId: "troll-invasion",
      presets: ["ironman"],
      name: "Troll Invasion",
    },
    {
      builtinId: "effigy-incubator",
      presets: ["main", "ironman"],
      name: "Effigy Incubator",
    },
    {
      builtinId: "marketplace-free-items",
      presets: ["main", "ironman"],
      name: "Marketplace Free Items",

      wiki: "",
      note: "Check in-game marketplace for free item!",
    },
    {
      builtinId: "crystal-tree-blossom",
      presets: ["ironman"],
      name: "Crystal Tree Blossom",
      note: "One blossom accumulates per day at the daily soft reset, up to 30 days.",
    },
  ],
};
const INITIAL_BUILTIN_IDS = Object.values(INITIAL_DEFAULTS)
  .flat()
  .map(({ builtinId }) => builtinId);

const MAIN_PRESET_IDS = new Set([
  "reaper-tasks",
  "invention-machine",
  "archaeology-research",
  "player-owned-ports",
  "player-owned-farm",
  "herb-run",
  "thalmunds-wares",
  "herby-werby",
  "penguin-hide-and-seek",
  "tears-of-guthix",
  "giant-oyster",
  "god-statues",
  "effigy-incubator",
  "marketplace-free-items",
]);
const IRONMAN_PRESET_IDS = new Set([
  ...MAIN_PRESET_IDS,
  "nemi-forest",
  "dream-of-iaia",
  "fort-forinthry-bonus-xp",
  "miscellania",
  "rune-shop-run",
  "broad-arrowheads",
  "herblore-shop-run",
  "troll-invasion",
]);

const DEFAULTS = {
  daily: structuredClone(INITIAL_DEFAULTS.daily),
  weekly: structuredClone(INITIAL_DEFAULTS.weekly).map((definition) => {
    if (definition.builtinId === "thalmunds-wares")
      return { ...definition, editable: true };
    if (definition.builtinId === "herblore-shop-run")
      return { ...definition, wiki: "" };
    return definition;
  }),
  monthly: structuredClone(INITIAL_DEFAULTS.monthly),
};

for (const definition of Object.values(DEFAULTS).flat()) {
  definition.presets = [
    ...(MAIN_PRESET_IDS.has(definition.builtinId) ||
    definition.builtinId === "clan-citadel-cap"
      ? ["main"]
      : []),
    ...(IRONMAN_PRESET_IDS.has(definition.builtinId) ? ["ironman"] : []),
  ];
}

// Reset times are UTC. Weekly resets Wednesday 00:00 UTC, monthly on the 1st.
const WEEKLY_RESET_DAY = 3; // 0=Sun … 3=Wed
const WARN_MS = { daily: 2 * 36e5, weekly: 24 * 36e5, monthly: 48 * 36e5 };
const CYCLES = {
  daily: {
    title: "Dailies",
    unit: "day",
    last(n) {
      return Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate());
    },
    next(l) {
      return l + 864e5;
    },
    prev(l) {
      return l - 864e5;
    },
  },
  weekly: {
    title: "Weeklies",
    unit: "week",
    last(n) {
      const m = Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate());
      return m - ((n.getUTCDay() - WEEKLY_RESET_DAY + 7) % 7) * 864e5;
    },
    next(l) {
      return l + 6048e5;
    },
    prev(l) {
      return l - 6048e5;
    },
  },
  monthly: {
    title: "Monthlies",
    unit: "month",
    last(n) {
      return Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), 1);
    },
    next(l) {
      const d = new Date(l);
      return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
    },
    prev(l) {
      const d = new Date(l);
      return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1);
    },
  },
};

const INITIAL_DEFAULT_SUBS = {
  "god-statues": [
    ["taverley", "Taverley"],
    ["falador", "Falador"],
    ["canifis", "Canifis"],
    ["yanille", "Yanille"],
    ["prifddinas", "Prifddinas"],
  ],
  "broad-arrowheads": [
    ["taverley", "Taverley"],
    ["lumbridge", "Lumbridge"],
  ],
  "herblore-shop-run": [
    ["taverley", "Taverley"],
    ["prifddinas", "Prifddinas"],
    ["granny-rowan", "Granny Rowan"],
  ],
  "rune-shop-run": [
    ["mage-bank", "Mage Bank"],
    ["wizards-guild", "Wizards’ Guild"],
    ["lunar-isle", "Lunar Isle"],
    ["mage-of-zamorak", "Mage of Zamorak"],
    ["pest-control", "Pest Control"],
    ["ali-s-discount-wares", "Ali’s Discount Wares", "After The Feud"],
  ],
};

const DEFAULT_SUBS = structuredClone(INITIAL_DEFAULT_SUBS);

export {
  CYCLES,
  DEFAULTS,
  DEFAULT_SUBS,
  INITIAL_BUILTIN_IDS,
  INITIAL_DEFAULTS,
  INITIAL_DEFAULT_SUBS,
  WARN_MS,
};
