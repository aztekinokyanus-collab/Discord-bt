// --- SKYHUB (6-part) - Part 1 ---
// (paste parts 1..6 in order into a single index.js)
require("dotenv").config();
const fs = require("fs");
const path = require("path");
const express = require("express");
const {
  Client,
  GatewayIntentBits,
  Partials,
  REST,
  Routes,
  SlashCommandBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
} = require("discord.js");

/* Simple JSON DB */
const DB_FILE = path.resolve("./db.json");
let DB = {
  money: {},
  bank: {},
  credit: {},
 users: {},  
 creditOwed: {},
 robCooldown: {},
  creditDeadline: {},
  creditBlockUntil: {},
  lastDaily: {},
  lastCreditTake: {},
  userBoosts: {}, // { luck:1, cash:1, bankBundleId?, adminAbuse?:{...} }
  bundles: {},
  // bankBundles: {},
  tempLuck: {}, // { uid: { mult, expires, mode } }
  lastInterest: 0,
  lastInterestRun: 0,
modDaily: {},
  companies: {}
};
function getUserSafe(id) {
  if (!DB.users) DB.users = {};

  if (!DB.users[id]) {
    DB.users[id] = {
      money: 5000,
      bank: 0,
      luck: 0,
      items: {},
    };
  }

  if (typeof DB.users[id].bank !== "number") DB.users[id].bank = 0;
  if (typeof DB.users[id].money !== "number") DB.users[id].money = 0;

  return DB.users[id];
}
function loadDB() {
  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, "utf8") || "{}";
      const parsed = JSON.parse(raw);
      DB = Object.assign(DB, parsed);
    } else saveDB();
  } catch (e) {
    console.error("loadDB error", e);
  }
}
function saveDB() {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(DB, null, 2));
  } catch (e) {
    console.error("saveDB", e);
  }
}
loadDB();

const TOKEN = process.env.DISCORD_TOKEN || "";
const CLIENT_ID = process.env.CLIENT_ID || "";
const GUILD_ID = process.env.GUILD_ID || "";
let OWNER_ID = process.env.OWNER_ID || "";

// Load the current owner from database if it exists, otherwise use env
if (DB.currentOwner) {
  OWNER_ID = DB.currentOwner;
}

if (!TOKEN || !CLIENT_ID || !GUILD_ID || !OWNER_ID) {
  console.error(
    "Please set DISCORD_TOKEN, CLIENT_ID, GUILD_ID and OWNER_ID in env.",
  );
  process.exit(1);
}

/* Keep-alive (Express) */
const app = express();
app.get("/", (req, res) => res.send("SkyHub running"));
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log("Keep-alive server active on port", PORT));

function ensureUser(id) {
  if (!DB.money) DB.money = {};
  if (!DB.bank) DB.bank = {};
  if (!DB.userBoosts) DB.userBoosts = {};
  if (!DB.lastDaily) DB.lastDaily = {};
  if (!DB.money[id]) DB.money[id] = 0;
  if (!DB.bank[id]) DB.bank[id] = 0;
  if (!DB.userBoosts[id]) DB.userBoosts[id] = { luck: 1, cash: 1 };
  if (!DB.lastDaily[id]) DB.lastDaily[id] = 0;
}

/* Configuration */
const DAILY_AMOUNT = 500;
const DAILY_COOLDOWN_MS = 24 * 3600 * 1000;
const CREDIT_MAX = 100000;
const CREDIT_MULT = 1.2;
const CREDIT_WEEKLY_MS = 7 * 24 * 3600 * 1000;
const SLOT_BASE_WIN = 0.7;
const MAX_BET = 250000;
const SEND_DAILY_LIMIT = 250000;
const INTEREST_BASE = 1.1; // 1.1x applied
const INTEREST_INTERVAL_MS = 3 * 24 * 3600 * 1000; // every 3 days
const SLOT_WIN_CHANCE = 0.7; // final win chance
const SLOT_JACKPOT_CHANCE = 0.05; // 0.5% jackpot chance

function fmt(n) {
  return Number(n || 0).toLocaleString();
} // --- SKYHUB - Part 2 ---
// Default bundles / bank-bundles
if (!DB.bundles || Object.keys(DB.bundles).length === 0) {
  DB.bundles = {
    1: {
      id: "1",
      name: "Bundle 1",
      price: 250000,
      luck: 1.1,
      cash: 1.2,
      permanent: true,
    },
    2: {
      id: "2",
      name: "Bundle 2",
      price: 500000,
      luck: 1.3,
      cash: 1.3,
      permanent: true,
    },
    3: {
      id: "3",
      name: "Bundle 3",
      price: 2500000,
      luck: 1.5,
      cash: 1.7,
      permanent: true,
    },
    4: {
      id: "4",
      name: "Bundle 4",
      price: 10000000,
      luck: 2.0,
      cash: 1.8,
      permanent: true,
    },
  };
}
if (!DB.bankBundles || Object.keys(DB.bankBundles || {}).length === 0) {
  DB.bankBundles = {
    b1: {
      id: "b1",
      name: "Bank Bundle 1",
      price: 2000000,
      mult: 1.2,
      reduceDays: 0,
    },
    b2: {
      id: "b2",
      name: "Bank Bundle 2",
      price: 3500000,
      mult: 1.4,
      reduceDays: 0,
    },
    b3: {
      id: "b3",
      name: "Bank Bundle 3",
      price: 5500000,
      mult: 1.5,
      reduceDays: 0,
    },
    b4: {
      id: "b4",
      name: "Bank Bundle 4",
      price: 10000000,
      mult: 1.8,
      reduceDays: 1,
    },
  };
}
saveDB();

/* Slot emoji pool: final decision — 25 common + 5 secret (very rare) + 1 ultra jackpot (10000x) */
const SLOT_SYMBOLS = [
  { emoji: "🍒", weight: 50, mult: 1.1 },
  { emoji: "🍋", weight: 48, mult: 1.1 },
  { emoji: "🍉", weight: 45, mult: 1.2 },
  { emoji: "🍇", weight: 43, mult: 1.2 },
  { emoji: "🍓", weight: 40, mult: 1.3 },
  { emoji: "🍍", weight: 38, mult: 1.3 },
  { emoji: "🥝", weight: 35, mult: 1.4 },
  { emoji: "🍎", weight: 34, mult: 1.4 },
  { emoji: "🍏", weight: 33, mult: 1.5 },
  { emoji: "🍊", weight: 32, mult: 1.5 },

  { emoji: "⭐", weight: 30, mult: 2 },
  { emoji: "🌟", weight: 29, mult: 2.2 },
  { emoji: "✨", weight: 28, mult: 2.3 },
  { emoji: "💫", weight: 27, mult: 2.4 },
  { emoji: "🔥", weight: 25, mult: 2.5 },

  { emoji: "🍀", weight: 23, mult: 3 },
  { emoji: "🌈", weight: 22, mult: 3.2 },
  { emoji: "💎", weight: 20, mult: 3.5 },
  { emoji: "🎲", weight: 18, mult: 4 },
  { emoji: "🎯", weight: 17, mult: 4.2 },

  { emoji: "🔔", weight: 16, mult: 4.5 },
  { emoji: "🔮", weight: 15, mult: 4.7 },
  { emoji: "🪙", weight: 14, mult: 5 },
  { emoji: "💰", weight: 12, mult: 6 },
  { emoji: "💵", weight: 11, mult: 6.5 },

  // 5 secret rare symbols (very low weight)
  { emoji: "👑", weight: 1, mult: 50 },
  { emoji: "🏆", weight: 0.6, mult: 10000 },
  { emoji: "💎✨", weight: 0.4, mult: 25000 },
  { emoji: "🦄", weight: 0.2, mult: 100000 },
  { emoji: "🌌", weight: 0.1, mult: 500000 },

  // Ultra jackpot symbol (lowest weight)
  { emoji: "🔱", weight: 0.05, mult: 1000000 },
];

let SLOT_TOTAL_WEIGHT = SLOT_SYMBOLS.reduce((s, x) => s + (x.weight || 0), 0);
function pickSymbol() {
  let r = Math.random() * SLOT_TOTAL_WEIGHT;
  for (const s of SLOT_SYMBOLS) {
    r -= s.weight || 0;
    if (r <= 0) return s;
  }
  return SLOT_SYMBOLS[0];
}

/* helpers for luck & temp boosts */
function hasTempLuck(uid, mode = "all") {
  const t = DB.tempLuck[uid];
  if (!t) return false;
  if (t.expires !== 0 && Date.now() > t.expires) return false;
  return t.mode === "all" || t.mode === mode;
}
function getTempLuckMult(uid, mode = "all") {
  const t = DB.tempLuck[uid];
  if (!t) return 1;
  if (t.expires !== 0 && Date.now() > t.expires) return 1;
  if (t.mode === "all" || t.mode === mode) return t.mult;
  return 1;
}
function getPermLuck(uid) {
  return (DB.userBoosts[uid] && DB.userBoosts[uid].luck) || 1;
}
function getCashBoost(uid) {
  return (DB.userBoosts[uid] && DB.userBoosts[uid].cash) || 1;
}
function getEffectiveLuck(uid, mode = "all") {
  return getPermLuck(uid) * getTempLuckMult(uid, mode);
} // --- SKYHUB - Part 3 ---
// Interest / periodic tasks
setInterval(() => {
  const now = Date.now();
  if (!DB.lastInterestRun) DB.lastInterestRun = 0;
  // hourly check only
  if (now - DB.lastInterestRun < 60 * 60 * 1000) return;
  // apply interest if interval passed
  if (now - DB.lastInterest >= INTEREST_INTERVAL_MS) {
    for (const uid of Object.keys(DB.bank || {})) {
      if (
        DB.creditBlockUntil &&
        DB.creditBlockUntil[uid] &&
        now < DB.creditBlockUntil[uid]
      )
        continue;
      let mult = INTEREST_BASE;
      const bid = DB.userBoosts[uid] && DB.userBoosts[uid].bankBundleId;
      if (bid && DB.bankBundles && DB.bankBundles[bid])
        mult *= DB.bankBundles[bid].mult;
      DB.bank[uid] = Math.floor((DB.bank[uid] || 0) * mult);
    }
    DB.lastInterest = now;
    saveDB();
  }
  DB.lastInterestRun = now;
}, 60 * 1000);

/* Discord client & slash commands */
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers,
  ],
  partials: [Partials.Channel],
});

const commands = [
  new SlashCommandBuilder()
    .setName("company")
    .setDescription("Manage your company")
    .setDMPermission(true),
  new SlashCommandBuilder()
    .setName("ping")
    .setDescription("Latency test")
    .setDMPermission(true),
  new SlashCommandBuilder()
    .setName("cash")
    .setDescription("Show your wallet & boosts")
    .setDMPermission(true),
  new SlashCommandBuilder()
    .setName("daily")
    .setDescription("Claim daily")
    .setDMPermission(true),
  new SlashCommandBuilder()
    .setName("coinflip")
    .setDescription("Coinflip (h/t)")
    .addStringOption((o) =>
      o
        .setName("side")
        .setDescription("h or t or heads/tails")
        .setRequired(true),
    )
    .addIntegerOption((o) =>
      o.setName("amount").setDescription("Amount").setRequired(true),
    )
    .setDMPermission(true),
  new SlashCommandBuilder()
    .setName("slot")
    .setDescription("Play slots")
    .addIntegerOption((o) =>
      o.setName("amount").setDescription("Bet amount").setRequired(true),
    )
    .setDMPermission(true),
  new SlashCommandBuilder()
    .setName("send")
    .setDescription("Send skycoin")
    .addUserOption((o) =>
      o.setName("user").setDescription("Target").setRequired(true),
    )
    .addIntegerOption((o) =>
      o.setName("amount").setDescription("Amount").setRequired(true),
    )
    .setDMPermission(true),
  new SlashCommandBuilder()
    .setName("credit")
    .setDescription("Take credit")
    .addIntegerOption((o) =>
      o.setName("amount").setDescription("Amount").setRequired(true),
    )
    .setDMPermission(true),
  new SlashCommandBuilder()
    .setName("creditpay")
    .setDescription("Repay credit")
    .addIntegerOption((o) =>
      o.setName("amount").setDescription("Amount").setRequired(true),
    )
    .setDMPermission(true),
  new SlashCommandBuilder()
    .setName("bundle")
    .setDescription("Open bundle shop")
    .setDMPermission(true),
  new SlashCommandBuilder()
    .setName("bank")
    .setDescription("Open bank menu")
    .setDMPermission(true),
  new SlashCommandBuilder()
    .setName("rise")
    .setDescription("Stop before it rises too high and crashes to multiply your money! (Max: 250k)")
    .addIntegerOption((o) =>
      o.setName("amount").setDescription("Bet amount").setRequired(false),
    )
    .addBooleanOption((o) =>
      o.setName("all").setDescription("Bet all your money").setRequired(false),
    )
    .setDMPermission(true),
  new SlashCommandBuilder()
    .setName("tower")
    .setDescription("Climb the tower to increase your multiplier! (Max: 250k)")
    .addIntegerOption((o) =>
      o.setName("amount").setDescription("Bet amount").setMinValue(1),
    )
    .addBooleanOption((o) =>
      o.setName("all").setDescription("Bet everything"),
    )
    .setDMPermission(true),
  new SlashCommandBuilder()
    .setName("change_owner")
    .setDescription("Transfer ownership (Owner only)")
    .addUserOption((o) =>
      o.setName("user").setDescription("New owner").setRequired(true),
    )
    .setDMPermission(true),
  new SlashCommandBuilder()
    .setName("admin")
    .setDescription("Owner admin panel")
    .setDMPermission(true),
  new SlashCommandBuilder()
    .setName("status")
    .setDescription("Check bot health status (Owner only)")
    .setDMPermission(true),
].map((c) => c.toJSON());

const rest = new REST({ version: "10" }).setToken(TOKEN);
async function registerCommands() {
  try {
    // Register commands globally
    await rest.put(Routes.applicationCommands(CLIENT_ID), {
      body: commands,
    });
    console.log("Global slash commands registered.");
  } catch (e) {
    console.error("Register commands error", e);
  }
}

client.once("clientReady", async () => {
  console.log("SkyHub Ready:", client.user.tag);
  await registerCommands();
}); // --- SKYHUB - Part 4 ---
// Awaiting admin-chat flows
const awaiting = {}; // adminId => { action, meta }
/* ================================
   SKY ADMIN & BUYERS PREFIX PANELS
   FULLY COMPATIBLE WITH SKYHUB
   ================================*/

const PREFIX = "nexon";
const SECOND_ADMIN_ROLE_ID = process.env.SECOND_ADMIN_ROLE_ID; // admin role
const BUYER_ROLE_ID = process.env.BUYER_ROLE_ID; // buyers role

if (!SECOND_ADMIN_ROLE_ID || !BUYER_ROLE_ID) {
  console.warn("[WARN] Role IDs missing in env");
}

client.on("messageCreate", async (msg) => {
  if (msg.author.bot) return;
  if (!msg.guild) return;

  const content = msg.content.toLowerCase();

  /* ===== SKY ADMIN ABUSE PANEL =====*/
  if (content === `${PREFIX} abuse`) {
    if (
      msg.author.id !== OWNER_ID &&
      !msg.member.roles.cache.has(SECOND_ADMIN_ROLE_ID)
    ) {
      return msg.reply("❌ You are not authorized to use this panel.");
    }

    return msg.reply({
      content: "🛠️ **Nexon admin abuse panel (Prefix)**",
      components: [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId("sky_admin_money")
            .setLabel("Give Money")
            .setStyle(ButtonStyle.Success),
        ),
      ],
    });
  }

  /* ===== SKY ADMİN  PANEL =====*/
  if (content === `${PREFIX} admin`) {
    if (!msg.member.roles.cache.has(BUYER_ROLE_ID)) {
      return msg.reply("❌ You are not authorized to use this panel.");
    }

    return msg.reply({
      content: "🛒 **admin panel**",
      components: [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId("sky_buyer_luck")
            .setLabel("Give Luck")
            .setStyle(ButtonStyle.Primary),
          new ButtonBuilder()
            .setCustomId("sky_buyer_money")
            .setLabel("Give Money")
            .setStyle(ButtonStyle.Success),
        ),
      ],
    });o
  }
/* ================= COMPANY SYSTEM ================= */

DB.companies ??= {};

function getCompanyIncome(company){
  const base = 50000; // 50k per level per hour
  return base * company.level;
}

if(content.startsWith("nexon company")){

  const args = content.trim().split(/\s+/);
  const sub = args[2];

  // ================= CREATE =================
  if(sub === "create"){

    if(DB.companies[msg.author.id])
      return msg.reply("❌ You already own a company.");

    const name = args.slice(3).join(" ");
    if(!name) return msg.reply("Usage: nexon company create <name>");

    const cost = 2000000;

    if((DB.money[msg.author.id] || 0) < cost)
      return msg.reply("❌ You need 2,000,000 to create a company.");

    DB.money[msg.author.id] -= cost;

    DB.companies[msg.author.id] = {
      name: name,
      level: 1,
      created: Date.now(),
      lastCollect: Date.now(),
      totalEarned: 0
    };

    saveDB();
    return msg.reply(`🏢 Company **${name}** created successfully!`);
  }

  // ================= INFO =================
  if(sub === "info"){

    const company = DB.companies[msg.author.id];
    if(!company)
      return msg.reply("❌ You don't own a company.");

    const income = getCompanyIncome(company);

    return msg.reply(
`🏢 Company: ${company.name}
Level: ${company.level}
Income per hour: ${income}
Total Earned: ${company.totalEarned}`
    );
  }

  // ================= UPGRADE =================
  if(sub === "upgrade"){

    const company = DB.companies[msg.author.id];
    if(!company)
      return msg.reply("❌ You don't own a company.");

    const cost = company.level * 3000000;

    if((DB.money[msg.author.id] || 0) < cost)
      return msg.reply(`❌ You need ${cost} to upgrade.`);

    DB.money[msg.author.id] -= cost;
    company.level++;

    saveDB();
    return msg.reply(`🚀 Company upgraded to level ${company.level}!`);
  }

  // ================= COLLECT =================
  if(sub === "collect"){

    const company = DB.companies[msg.author.id];
    if(!company)
      return msg.reply("❌ You don't own a company.");

    const now = Date.now();
    const diff = now - company.lastCollect;

    if(diff < 3600000)
      return msg.reply("⏳ You can collect once every 1 hour.");

    const hours = Math.floor(diff / 3600000);
    const income = getCompanyIncome(company) * hours;

    DB.money[msg.author.id] =
      (DB.money[msg.author.id] || 0) + income;

    company.lastCollect = now;
    company.totalEarned += income;

    saveDB();
    return msg.reply(`💰 You collected ${income} from your company.`);
  }

  // ================= DELETE =================
  if(sub === "delete"){

    if(!DB.companies[msg.author.id])
      return msg.reply("❌ You don't own a company.");

    delete DB.companies[msg.author.id];
    saveDB();

    return msg.reply("🏢 Company deleted.");
  }

  // ================= HELP =================
  return msg.reply(
`🏢 Company Commands:
nexon company create <name>
nexon company info
nexon company upgrade
nexon company collect
nexon company delete`
  );
}
/* ================= FISH COOLDOWN SYSTEM ================= */

// Auto-create DB fields safely
DB.fishCooldown ??= 0;      // global cooldown seconds
DB.fishUserCd ??= {};       // per-user timestamps

// ================= OWNER COMMAND =================
if(content.startsWith("nexon fish cooldown")){

  const ownerId = process.env.OWNER_ID;

  if(!ownerId)
    return msg.reply("⚠ OWNER_ID missing in .env");

  if(msg.author.id !== ownerId)
    return msg.reply("Owner only.");

  const args = content.trim().split(/\s+/);

  if(args.length < 4)
    return msg.reply("Usage: nexon fish cooldown <seconds>");

  const seconds = parseInt(args[3]);

  if(isNaN(seconds) || seconds < 0)
    return msg.reply("Enter valid number of seconds.");

  DB.fishCooldown = seconds;
  saveDB();

  return msg.reply(`🎣 Fishing cooldown set to ${seconds} seconds.`);
}

// ================= APPLY COOLDOWN INSIDE FISH =================
if(content === "nexon fish"){

  const cdSeconds = DB.fishCooldown || 0;

  if(cdSeconds > 0){

    const now = Date.now();
    const last = DB.fishUserCd[msg.author.id] || 0;
    const diff = now - last;

    if(diff < cdSeconds * 1000){
      const remaining = Math.ceil((cdSeconds*1000 - diff) / 1000);
      return msg.reply(`⏳ Wait ${remaining}s before fishing again.`);
    }

    DB.fishUserCd[msg.author.id] = now;
    saveDB();
  }

  // ⚠ DO NOT put return here
  // Let your normal fish code continue below
}
/* =========================================
   NEXON FISHING SYSTEM - FULL FINAL
   Compatible with your DB structure
   ========================================= */

DB.fishing ??= {};
DB.fishSnap ??= { level: 0, ends: 0 };

function getFishUser(id){
  if(!DB.fishing[id]){
    DB.fishing[id] = {
      rod: "Wooden Rod",
      bundle: 0
    };
  }
  return DB.fishing[id];
}

function addMoney(id, amount){
  if(!DB.money[id]) DB.money[id] = 0;
  DB.money[id] += amount;
}

/* ================= FISH (100) ================= */

const FISH_LIST = [/* 100 fish same as before */ 
"Golden Carp","Silver Tuna","Blue Marlin","Shadow Eel","Crystal Koi",
"Inferno Shark","Glacier Salmon","Void Catfish","Emerald Pike","Storm Ray",
"Phantom Bass","Obsidian Trout","Mythic Angler","Scarlet Snapper","Ocean King",
"Dark Swordfish","Venom Barracuda","Azure Whale","Frost Minnow","Blaze Guppy",
"Toxic Flounder","Ancient Cod","Thunder Haddock","Neon Tilapia","Bloodfin",
"Ghost Sardine","Lava Kraken","Deep Sea Serpent","Diamond Fish","Plasma Carp",
"Ironjaw Shark","Celestial Tuna","Nightfall Eel","Radioactive Koi","Cyber Salmon",
"Frozen Pike","Molten Catfish","Eclipse Ray","Gravity Bass","Venus Snapper",
"Mars Trout","Galaxy Shark","Solar Flarefish","Astro Marlin","Venom Shark",
"Crystal Swordfish","Rainbow Guppy","Feral Carp","Savage Tuna","Steelhead",
"Wild Pike","Ocean Phantom","Mystic Ray","Ancient Shark","Rogue Snapper",
"Neptune Fish","Poseidon Carp","Stormbringer","Hydra Fish","Titan Bass",
"Shadow Marlin","Mega Tuna","Ultra Cod","Hyper Salmon","Turbo Guppy",
"Rift Eel","Chaos Shark","Void Ray","Eternal Koi","Spirit Fish",
"Dragon Carp","Phoenix Tuna","Cursed Bass","Legendary Pike","Divine Shark",
"Omega Ray","Beta Fish","Alpha Tuna","Giga Marlin","Darkness Eel",
"Lightbringer","Blood Shark","Nova Salmon","Frostbite Carp","Thunderstrike",
"Deep Terror","Sea Beast","Mutant Guppy","Skyfish","Abyss Walker",
"Blackwater Cod","Coral King","Sapphire Ray","Ruby Snapper","Oblivion Fish",
"Starfish King","Venomscale","Steel Shark","Titanium Tuna","Chaos Pike"
];

/* ================= 50 VALUE MUTATIONS ================= */

const VALUE_MUTATIONS = [
{name:"Shiny",mult:1.2},{name:"Golden",mult:1.5},{name:"Platinum",mult:1.8},
{name:"Diamond",mult:2},{name:"Radioactive",mult:2.2},{name:"Ancient",mult:2.5},
{name:"Cursed",mult:2.7},{name:"Blessed",mult:3},{name:"Mythic",mult:3.5},
{name:"Divine",mult:4},{name:"Titanic",mult:4.2},{name:"Gigantic",mult:4.5},
{name:"Enchanted",mult:2.1},{name:"Corrupted",mult:2.8},{name:"Sacred",mult:3.2},
{name:"Legendary",mult:5},{name:"Transcendent",mult:6},{name:"Godlike",mult:7},
{name:"Heavenly",mult:8},{name:"Celestial",mult:9},{name:"Omega",mult:10},
{name:"Hypercharged",mult:3.7},{name:"Overclocked",mult:2.9},{name:"Alpha",mult:2.4},
{name:"Beta",mult:1.9},{name:"Gamma",mult:2.6},{name:"Delta",mult:2.3},
{name:"Eternal",mult:4.8},{name:"Chaos",mult:3.4},{name:"Void",mult:3.9},
{name:"Molten",mult:2.2},{name:"Frozen",mult:2.1},{name:"Stormborn",mult:3},
{name:"Blazing",mult:2.7},{name:"Glowing",mult:1.6},{name:"Lunar",mult:2.5},
{name:"Solar",mult:2.8},{name:"Astral",mult:3.6},{name:"Rifted",mult:3.3},
{name:"Shadowed",mult:2.9},{name:"Lightforged",mult:3.1},{name:"Arcane",mult:2.4},
{name:"Mutated",mult:2.2},{name:"Toxic",mult:2.5},{name:"Venomous",mult:2.6},
{name:"Infernal",mult:3.2},{name:"Frostborn",mult:2.3},{name:"Crystallized",mult:2.7},
{name:"Titanium",mult:3.8},{name:"Oblivion",mult:5}
];

/* ================= EXTRA MUTATIONS ================= */

const EXTRA_MUTATIONS = [
"Glow","Burning","Electric","Phantom","Spirit","Gravity","Steel",
"Cyber","Neon","Savage","Rogue","Wild","Ancient Aura","Darkness",
"Light","Energy","Blood","Venom","Feral","Prime",
"Ultra","Mega","Hyper","Storm","Flame","Ice",
"Thunder","Cosmic","Galaxy","Abyss"
];

/* ================= RODS ================= */

const RODS = [
{name:"Wooden Rod",price:0,luck:1,kg:1},
{name:"Iron Rod",price:10000,luck:1.1,kg:1.1},
{name:"Steel Rod",price:25000,luck:1.2,kg:1.2},
{name:"Golden Rod",price:50000,luck:1.3,kg:1.3},
{name:"Diamond Rod",price:100000,luck:1.5,kg:1.4},
{name:"Mythic Rod",price:250000,luck:1.8,kg:1.6},
{name:"Void Rod",price:500000,luck:2,kg:1.8},
{name:"Storm Rod",price:750000,luck:2.2,kg:2},
{name:"Celestial Rod",price:1000000,luck:2.5,kg:2.2},
{name:"Titan Rod",price:2000000,luck:3,kg:2.5},
{name:"Omega Rod",price:3500000,luck:3.5,kg:3},
{name:"God Rod",price:5000000,luck:4,kg:3.5},
{name:"Infinity Rod",price:8000000,luck:5,kg:4},
{name:"Quantum Rod",price:12000000,luck:6,kg:4.5},
{name:"Nexon Rod",price:20000000,luck:8,kg:5}
];

/* ================= BUNDLES ================= */

const FISH_BUNDLES = [
{id:1,name:"Fisher I",price:250000,cash:1.2,luck:1.1},
{id:2,name:"Fisher II",price:750000,cash:1.4,luck:1.3},
{id:3,name:"Fisher III",price:2000000,cash:1.7,luck:1.6},
{id:4,name:"Fisher IV",price:5000000,cash:2,luck:2}
];

/* ================= ADVANCED SNAP SYSTEM ================= */

DB.fishSnap ??= {
  level: 0,
  ends: 0
};

function parseDuration(str){
  if(!str) return null;

  const match = str.match(/^(\d+)(s|m|h)$/i);
  if(!match) return null;

  const value = parseInt(match[1]);
  const unit = match[2].toLowerCase();

  if(unit === "s") return value * 1000;
  if(unit === "m") return value * 60 * 1000;
  if(unit === "h") return value * 60 * 60 * 1000;

  return null;
}

if(content.startsWith("nexon fish snap")){

  const ownerId = process.env.OWNER_ID;

  if(!ownerId)
    return msg.reply("⚠ OWNER_ID not set in .env");

  if(msg.author.id !== ownerId)
    return msg.reply("Owner only.");

  const args = content.trim().split(/\s+/);

  if(args.length < 5)
    return msg.reply("Usage: nexon fish snap <level> <duration>\nExample: nexon fish snap 3 10m");

  const level = parseInt(args[3]);
  const durationRaw = args[4];

  if(![1,2,3].includes(level))
    return msg.reply("Level must be 1, 2 or 3.");

  const durationMs = parseDuration(durationRaw);

  if(!durationMs)
    return msg.reply("Use duration like 30s, 10m, 1h");

  DB.fishSnap.level = level;
  DB.fishSnap.ends = Date.now() + durationMs;

  saveDB();

  return msg.reply(`⚡ Snap Level ${level} activated for ${durationRaw}`);
}

/* ================= ROD BUY ================= */

if(content.startsWith("nexon rod buy")){
  const name = content.replace("nexon rod buy ","").trim();
  const rod = RODS.find(r=>r.name.toLowerCase()===name.toLowerCase());
  if(!rod) return msg.reply("Rod not found.");

  const uid = msg.author.id;
  if(!DB.money[uid]) DB.money[uid]=0;
  if(DB.money[uid] < rod.price) return msg.reply("Not enough money.");

  DB.money[uid] -= rod.price;
  getFishUser(uid).rod = rod.name;
  saveDB();
  return msg.reply(`🪝 Bought & equipped ${rod.name}`);
}

/* ================= BUNDLE BUY ================= */

if(content.startsWith("nexon bundle buy")){
  const id = parseInt(content.split(" ")[3]);
  const bundle = FISH_BUNDLES.find(b=>b.id===id);
  if(!bundle) return msg.reply("Bundle not found.");

  const uid = msg.author.id;
  if(!DB.money[uid]) DB.money[uid]=0;
  if(DB.money[uid] < bundle.price) return msg.reply("Not enough money.");

  DB.money[uid] -= bundle.price;
  getFishUser(uid).bundle = bundle.id;
  saveDB();
  return msg.reply(`📦 Bought ${bundle.name}`);
}

/* ================= FISH ================= */

if(content === "nexon fish"){

  if(DB.fishSnap.ends && Date.now() > DB.fishSnap.ends){
    DB.fishSnap.level = 0;
    DB.fishSnap.ends = 0;
  }

  const snap = DB.fishSnap.level || 0;
  const uid = msg.author.id;

  const fishUser = getFishUser(uid);
  const rod = RODS.find(r=>r.name===fishUser.rod);
  const bundle = FISH_BUNDLES.find(b=>b.id===fishUser.bundle);

  const bundleCash = bundle ? bundle.cash : 1;
  const bundleLuck = bundle ? bundle.luck : 1;

  const fish = FISH_LIST[Math.floor(Math.random()*FISH_LIST.length)];

  let kg = (Math.random()*10+1) * rod.kg;
  kg *= (1 + snap*0.25);

  let value = kg * 1000;

  const mutationChance = (0.15 + snap*0.15 + rod.luck*0.02) * bundleLuck;

  let mutations = [];

  if(Math.random() < mutationChance){
    const m = VALUE_MUTATIONS[Math.floor(Math.random()*VALUE_MUTATIONS.length)];
    mutations.push(m.name);
    kg *= m.mult;
    value *= m.mult;

    if(Math.random() < 0.04){
      const extra = EXTRA_MUTATIONS[Math.floor(Math.random()*EXTRA_MUTATIONS.length)];
      mutations.push(extra);
    }
  }

  value = Math.floor(value * bundleCash);
  kg = kg.toFixed(2);

  addMoney(uid, value);
  saveDB();

  return msg.reply(
`🎣 You caught **${fish}**
⚖️ ${kg} KG
💰 ${value.toLocaleString()}
${mutations.length ? "✨ " + mutations.join(", ") : ""}`
  );
}

/* ================================
   NEXON ROULETTE SYSTEM
   ================================ */

if (content.startsWith(`${PREFIX} roulette`)) {
  const args = content.split(" ").slice(2);

  if (args.length < 2) {
    return msg.reply("❌ Usage: `nexon roulette <bet> <color|number>`");
  }

  const bet = parseInt(args[0]);
  const choice = args[1];

  if (isNaN(bet) || bet <= 0) {
    return msg.reply("❌ Invalid bet amount.");
  }

  if (bet > 250000) {
    return msg.reply("❌ Max bet is **250,000**.");
  }

  const colors = {
    red: [1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36],
    black: [2,4,6,8,10,11,13,15,17,20,22,24,26,28,29,31,33,35],
    green: [0],
  };

  const spinNumber = Math.floor(Math.random() * 37);
  let spinColor = "green";
  if (colors.red.includes(spinNumber)) spinColor = "red";
  if (colors.black.includes(spinNumber)) spinColor = "black";

  const spinMsg = await msg.reply("🎰 **Spinning the roulette...**");

  await new Promise(r => setTimeout(r, 1200));
  await spinMsg.edit("🎰 **Spinning...** 🔴⚫🟢");

  await new Promise(r => setTimeout(r, 1200));
  await spinMsg.edit(`🎯 **Result:** ${spinNumber} (${spinColor})`);

  let win = false;
  let multiplier = 0;

  if (!isNaN(choice)) {
    const numChoice = parseInt(choice);
    if (numChoice === spinNumber) {
      win = true;
      multiplier = spinNumber === 0 ? 14 : 36;
    }
  } else {
    if (choice === spinColor) {
      win = true;
      multiplier = choice === "green" ? 14 : 2;
    }
  }

  if (win) {
    const reward = bet * multiplier;
    return msg.reply(
      `✅ **YOU WON!**\n` +
      `Bet: **${bet.toLocaleString()}**\n` +
      `Multiplier: **x${multiplier}**\n` +
      `💰 Reward: **${reward.toLocaleString()}**`
    );
  } else {
    return msg.reply(
      `❌ **You lost!**\n` +
      `Bet: **${bet.toLocaleString()}**`
    );
 }
 }/* ================================
   NEXON MARKET (AUTO % GAME - FIXED)
   ================================ */

if (content.startsWith(`${PREFIX} market`)) {
  const args = content.split(" ").slice(2);

  if (args.length < 2)
    return msg.reply("❌ Usage: `nexon market <bet> <up|down>`");

  const bet = parseInt(args[0]);
  const prediction = args[1];

  if (isNaN(bet) || bet <= 0)
    return msg.reply("❌ Invalid bet amount.");

  if (bet > 250000)
    return msg.reply("❌ Max bet is **250,000**.");

  if (!["up", "down"].includes(prediction))
    return msg.reply("❌ Prediction must be `up` or `down`.");

  const user = getUserSafe(msg.author.id);
  if (user.money < bet)
    return msg.reply("❌ You don't have enough money.");

  // take bet
  user.money -= bet;

  let percent = 0;
  let ticks = 0;
  const MAX_TICKS = 12;

  const luck = Math.min(user.luck || 0, 3);

  const marketMsg = await msg.reply(
    `📊 **NEXON MARKET**\n` +
    `Prediction: **${prediction.toUpperCase()}**\n` +
    `Market moving...`
  );

  const interval = setInterval(async () => {
    ticks++;

    // balanced movement
    const baseMove = Math.random() * 6 + 2; // 2% – 8%
    const direction = Math.random() < 0.5 ? -1 : 1;

    percent += baseMove * direction;

    // luck effect (neutral, not forced up)
    percent += (Math.random() - 0.5) * luck;

    // hard caps
    percent = Math.max(-30, Math.min(45, percent));

    try {
      await marketMsg.edit(
        `📊 **NEXON MARKET**\n` +
        `Prediction: **${prediction.toUpperCase()}**\n` +
        `Market change: **${percent.toFixed(1)}%**`
      );
    } catch {
      clearInterval(interval);
      return;
    }

    // AUTO STOP
    if (ticks >= MAX_TICKS || Math.random() < Math.abs(percent) / 60) {
      clearInterval(interval);

      const finalDir = percent >= 0 ? "up" : "down";
      const win = finalDir === prediction;

      if (win) {
        const profitPercent = Math.abs(percent) / 100;
        const reward = Math.floor(bet + bet * profitPercent);

        user.money += reward;

        await marketMsg.edit(
          `✅ **MARKET CLOSED**\n` +
          `Direction: **${finalDir.toUpperCase()}**\n` +
          `Final change: **${percent.toFixed(1)}%**\n\n` +
          `💰 You won **${reward.toLocaleString()}**`
        );
      } else {
        await marketMsg.edit(
          `❌ **MARKET CLOSED**\n` +
          `Direction: **${finalDir.toUpperCase()}**\n` +
          `Final change: **${percent.toFixed(1)}%**\n\n` +
          `You lost **${bet.toLocaleString()}**`
        );
      }

      fs.writeFileSync(DB_FILE, JSON.stringify(DB, null, 2));
    }
  }, 900);
 }/* ================================
   NEXON CRYPTO SYSTEM (FINAL)
   ================================ */

// INIT
if (!DB.crypto) {
  DB.crypto = {
    nexo:  { name: "NexonCoin", price: 1200 },
    sky:   { name: "SkyToken",  price: 2500 },
    core:  { name: "CoreX",     price: 900 },
    flux:  { name: "Flux",      price: 4000 },
    void:  { name: "Void",      price: 6800 },
    pulse: { name: "Pulse",     price: 9500 },
    iron:  { name: "Iron",      price: 3200 },
    ghost: { name: "Ghost",     price: 12000 },
  };
}

if (!DB.cryptoWallets) DB.cryptoWallets = {};

// SAFE USER
function getUserSafe(id) {
  if (!DB.money[id]) DB.money[id] = 5000;
  if (!DB.bank[id]) DB.bank[id] = 0;
  return {
    money: DB.money[id],
    bank: DB.bank[id],
    id,
  };
}

// WALLET
function getCryptoWallet(id) {
  if (!DB.cryptoWallets[id]) DB.cryptoWallets[id] = {};
  return DB.cryptoWallets[id];
}

// MARKET (normal + ani crash/pump)
function updateMarket() {
  for (const c of Object.values(DB.crypto)) {
    let change;

    // %15 ihtimalle ANİ hareket
    if (Math.random() < 0.15) {
      change = (Math.random() * 60 - 30) / 100; // -30% / +30%
    } else {
      change = (Math.random() * 10 - 5) / 100; // -5% / +5%
    }

    c.price = Math.max(100, Math.floor(c.price * (1 + change)));
  }
}

/* ===== CRYPTO MARKET ===== */
if (content === `${PREFIX} crypto`) {
  updateMarket();

  const list = Object.entries(DB.crypto)
    .map(
      ([k, c]) =>
        `🪙 **${c.name}** (${k.toUpperCase()})\nPrice: **${c.price.toLocaleString()}**`
    )
    .join("\n\n");

  saveDB();

  return msg.reply({
    embeds: [
      {
        title: "💎 Nexon Crypto Market",
        description:
          list +
          `\n\n🟢 Buy: \`${PREFIX} cbuy <coin> <amount>\`\n🔴 Sell: \`${PREFIX} csell <coin> <amount>\`\n📦 Wallet: \`${PREFIX} cwallet\``,
        color: 0x00ffff,
      },
    ],
  });
}

/* ===== BUY (BANK ONLY) ===== */
if (content.startsWith(`${PREFIX} cbuy`)) {
  const [, , coinKey, amt] = content.split(" ");
  const amount = parseInt(amt);

  const coin = DB.crypto[coinKey];
  if (!coin) return msg.reply("❌ Coin not found.");
  if (!amount || amount <= 0) return msg.reply("❌ Invalid amount.");

  updateMarket();

  const user = getUserSafe(msg.author.id);
  const wallet = getCryptoWallet(msg.author.id);

  const cost = coin.price * amount;

if (cost > 1e12) // 1 TRİLYON
  return msg.reply("❌ Max investment is 1,000,000,000,000.");

  if (user.bank < cost)
    return msg.reply("❌ You need this money in your **BANK**.");

  DB.bank[msg.author.id] -= cost;
  wallet[coinKey] = (wallet[coinKey] || 0) + amount;

  saveDB();

  return msg.reply(
    `✅ Bought **${amount} ${coin.name}**\n💳 Cost: **${cost.toLocaleString()}** (BANK)`
  );
}

/* ===== SELL ===== */
if (content.startsWith(`${PREFIX} csell`)) {
  const [, , coinKey, amt] = content.split(" ");
  const amount = parseInt(amt);

  const coin = DB.crypto[coinKey];
  if (!coin) return msg.reply("❌ Coin not found.");
  if (!amount || amount <= 0) return msg.reply("❌ Invalid amount.");

  updateMarket();

  const wallet = getCryptoWallet(msg.author.id);
  if (!wallet[coinKey] || wallet[coinKey] < amount)
    return msg.reply("❌ You don't have enough of this coin.");

  const gain = coin.price * amount;

  wallet[coinKey] -= amount;
  if (wallet[coinKey] <= 0) delete wallet[coinKey];

  DB.bank[msg.author.id] += gain;

  saveDB();

  return msg.reply(
    `💰 Sold **${amount} ${coin.name}**\n🏦 Earned: **${gain.toLocaleString()}** (BANK)`
  );
}

/* ===== CRYPTO WALLET ===== */
if (content === `${PREFIX} cwallet`) {
  const wallet = getCryptoWallet(msg.author.id);

  if (!Object.keys(wallet).length)
    return msg.reply("📦 Your crypto wallet is empty.");

  const list = Object.entries(wallet)
    .map(([k, v]) => {
      const c = DB.crypto[k];
      return `🪙 **${c.name}**: ${v} (≈ ${(c.price * v).toLocaleString()})`;
    })
    .join("\n");

  return msg.reply({
    embeds: [
      {
        title: "📦 Your Crypto Wallet",
        description: list,
        color: 0x00ff99,
      },
    ],
  });
}/* ================================
   NEXON MYSTERY GAME (ONE BLOCK)
   ================================ */

DB.mysteryGames ??= {};

// yardımcı
function randMultiplier() {
  // 0.2x – 5x arası (gizli)
  return Math.round((Math.random() * 4.8 + 0.2) * 100) / 100;
}

// ===== START GAME =====
if (content.startsWith(`${PREFIX} mystery `)) {
  const args = content.split(" ");

  // stay / skip AYRI
  if (args[2] === "stay" || args[2] === "skip") {
    // aşağıda handle ediliyor
  } else {
    const amount = parseInt(args[2]);
    const coinKey = args[3]?.toLowerCase();

    if (!amount || amount <= 0) return msg.reply("❌ Invalid bet.");
    if (!DB.crypto[coinKey]) return msg.reply("❌ Invalid crypto.");

    const user = getUserSafe(msg.author.id);
    const price = DB.crypto[coinKey].price;
    const cost = price * amount;

    if (user.bank < cost)
      return msg.reply("❌ Not enough **BANK** money.");

    // eski oyun varsa sil
    delete DB.mysteryGames[msg.author.id];

    // parayı kes
    DB.bank[msg.author.id] -= cost;

    DB.mysteryGames[msg.author.id] = {
      coin: coinKey,
      amount,
      betValue: cost,
      skips: 5,
      multiplier: randMultiplier(),
    };

    saveDB();

    return msg.reply({
      embeds: [
        {
          title: "❓ NEXON MYSTERY",
          description:
            `🤖 **AI Insight:** Multiplier looks **UNKNOWN**\n\n` +
            `🪙 Bet: **${amount} ${coinKey.toUpperCase()}**\n` +
            `❓ Multiplier: **???**\n` +
            `⏭️ Skips left: **5**\n\n` +
            `▶️ **Stay:** \`${PREFIX} mystery stay\`\n` +
            `⏭️ **Skip:** \`${PREFIX} mystery skip\``,
          color: 0x9b59b6,
        },
      ],
    });
  }
}

/* ===== STAY ===== */
if (content === `${PREFIX} mystery stay`) {
  const game = DB.mysteryGames[msg.author.id];
  if (!game) return msg.reply("❌ No active mystery game.");

  const win =
    Math.round(game.betValue * game.multiplier);

  DB.bank[msg.author.id] += win;
  delete DB.mysteryGames[msg.author.id];
  saveDB();

  return msg.reply({
    embeds: [
      {
        title: "🎉 MYSTERY RESULT",
        description:
          `🔍 Multiplier was: **${game.multiplier}x**\n\n` +
          `💰 You won: **${win.toLocaleString()}**\n` +
          `🏦 Added to BANK`,
        color: 0x2ecc71,
      },
    ],
  });
}

/* ===== SKIP ===== */
if (content === `${PREFIX} mystery skip`) {
  const game = DB.mysteryGames[msg.author.id];
  if (!game) return msg.reply("❌ No active mystery game.");

  if (game.skips <= 0)
    return msg.reply("❌ No skips left.");

  const old = game.multiplier;
  game.skips--;
  game.multiplier = randMultiplier();

  saveDB();

  return msg.reply({
    embeds: [
      {
        title: "⏭️ SKIPPED",
        description:
          `❌ Skipped multiplier: **${old}x**\n` +
          `❓ New multiplier: **???**\n` +
          `⏭️ Skips left: **${game.skips}**\n\n` +
          `▶️ Stay: \`${PREFIX} mystery stay\`\n` +
          `⏭️ Skip: \`${PREFIX} mystery skip\``,
        color: 0xf1c40f,
      },
    ],
  });
}/* ================================
   NEXON CRYPTO WHEEL
   ================================ */

DB.cryptoWallets ??= {};

// WALLET
function getCryptoWallet(id) {
  if (!DB.cryptoWallets[id]) DB.cryptoWallets[id] = {};
  return DB.cryptoWallets[id];
}

// WHEEL POOL
const WHEEL_RESULTS = [
  { multi: 0, emoji: "💀", chance: 15 },
  { multi: 0.5, emoji: "😬", chance: 15 },
  { multi: 1, emoji: "😐", chance: 20 },
  { multi: 1.5, emoji: "🙂", chance: 15 },
  { multi: 2, emoji: "😎", chance: 12 },
  { multi: 3, emoji: "🔥", chance: 8 },
  { multi: 5, emoji: "💎", chance: 4 },
  { multi: 10, emoji: "👑", chance: 1 },
];

// PICK RESULT
function spinWheel() {
  const roll = Math.random() * 100;
  let total = 0;
  for (const r of WHEEL_RESULTS) {
    total += r.chance;
    if (roll <= total) return r;
  }
  return WHEEL_RESULTS[0];
}

/* ===== START WHEEL ===== */
if (content.startsWith(`${PREFIX} cwheel `)) {
  const [, , betStr, coin] = content.split(" ");
  const bet = parseInt(betStr);

  if (!bet || bet <= 0) return msg.reply("❌ Invalid bet.");
  if (!DB.crypto[coin]) return msg.reply("❌ Invalid crypto coin.");

  const wallet = getCryptoWallet(msg.author.id);
  if (!wallet[coin] || wallet[coin] < bet)
    return msg.reply("❌ Not enough crypto.");

  // TAKE BET
  wallet[coin] -= bet;
  saveDB();

  const wheelEmojis = ["💀", "😬", "😐", "🙂", "😎", "🔥", "💎", "👑"];
  const result = spinWheel();

  const wheelMsg = await msg.reply({
    embeds: [{
      title: "🎡 NEXON CRYPTO WHEEL",
      description:
        `Bet: **${bet} ${coin.toUpperCase()}**\n\n` +
        `Spinning...\n\n` +
        `▶️ ${wheelEmojis.join(" | ")}`,
      color: 0xf39c12,
    }]
  });

  let spins = 0;

  const interval = setInterval(async () => {
    spins++;

    // fake animation shuffle
    const shuffled = wheelEmojis
      .sort(() => Math.random() - 0.5)
      .join(" | ");

    try {
      await wheelMsg.edit({
        embeds: [{
          title: "🎡 NEXON CRYPTO WHEEL",
          description:
            `Bet: **${bet} ${coin.toUpperCase()}**\n\n` +
            `Spinning...\n\n` +
            `▶️ ${shuffled}`,
          color: 0xf39c12,
        }]
      });
    } catch {
      clearInterval(interval);
    }

    if (spins >= 6) {
      clearInterval(interval);

      const win = Math.floor(bet * result.multi);
      if (win > 0) {
        wallet[coin] = (wallet[coin] || 0) + win;
        saveDB();
      }

      await wheelMsg.edit({
        embeds: [{
          title: "🎯 WHEEL RESULT",
          description:
            `Result: ${result.emoji} **x${result.multi}**\n\n` +
            `Bet: **${bet} ${coin.toUpperCase()}**\n` +
            `🏆 Win: **${win} ${coin.toUpperCase()}**`,
          color: result.multi >= 2 ? 0x2ecc71 : 0xe74c3c,
        }]
      });
    }
  }, 900);

  return;
}/* ===== NEXON SAY ===== */
if (content.startsWith(`${PREFIX} say`)) {
  const text = content.slice((PREFIX + " say").length).trim();

  if (!text)
    return msg.reply("❌ Say *what*? Give me a word 😄");

  const reactions = [
    "🔥", "😈", "👀", "💀", "🧠", "⚡", "🗿", "🤯", "🚀", "🌀"
  ];

  const moods = [
    "is feeling kinda dangerous",
    "has entered the chat",
    "sounds suspicious",
    "is not what it seems",
    "hits different at 3AM",
    "lowkey goes hard",
    "feels illegal but isn’t",
    "is giving main character energy",
  ];

  const emoji =
    reactions[Math.floor(Math.random() * reactions.length)];
  const mood =
    moods[Math.floor(Math.random() * moods.length)];

  return msg.reply({
    embeds: [{
      title: "🗣️ Nexon Say",
      description:
        `${emoji} **${text.toUpperCase()}**\n` +
        `🧩 *${text}* ${mood}.`,
      color: 0xff66ff,
      footer: {
        text: "Nexon AI is watching 👁️"
      }
    }]
  });
}/* ===== NEXON ROAST ===== */
if (content.startsWith(`${PREFIX} roast`)) {
  const target =
    msg.mentions.users.first() ||
    msg.guild.members.cache.get(content.split(" ")[2])?.user;

  if (!target)
    return msg.reply("❌ Who am I roasting? Mention someone 😈");

  if (target.bot)
    return msg.reply("🤖 Roasting bots is pointless. They feel nothing.");

  // Son mesajları çek
  const messages = await msg.channel.messages.fetch({ limit: 20 });

  const userMsgs = messages
    .filter(m => m.author.id === target.id)
    .map(m => m.content.toLowerCase())
    .join(" ");

  if (!userMsgs)
    return msg.reply("❌ Not enough data to roast. Too quiet 🤐");

  // Kelime analizi
  const words = userMsgs
    .replace(/[^a-zA-Z0-9 ]/g, "")
    .split(" ")
    .filter(w => w.length > 3);

  const freq = {};
  for (const w of words) freq[w] = (freq[w] || 0) + 1;

  const topWords = Object.entries(freq)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(e => e[0]);

  const roastLines = [
    `Talks a lot about **${topWords[0] || "nothing"}**, still says nothing.`,
    `Has opinions but no conclusions.`,
    `Types fast, thinks slow.`,
    `Main character energy… in a filler episode.`,
    `Confidence is high, accuracy is low.`,
    `Bro thinks he's cooking, the kitchen is on fire.`,
    `Too loud for someone this wrong.`,
    `Living proof that typing ≠ knowing.`,
  ];

  const pick = roastLines[Math.floor(Math.random() * roastLines.length)];

  return msg.reply({
    embeds: [{
      title: "🔥 Nexon Roast",
      description:
        `🎯 Target: **${target.username}**\n\n` +
        `🧠 Analysis complete...\n` +
        `💀 **${pick}**`,
      color: 0xff0000,
      footer: {
        text: "Roast powered by recent messages 😈"
      }
    }]
  });
}/* ================================
   NEXON RATE SYSTEM
   ================================ */

if (content.startsWith(`${PREFIX} rate`)) {
  const target =
    msg.mentions.users.first() || msg.author;

  // RANDOM RATES
  const iq = Math.floor(Math.random() * 11); // 0-10
  const cringe = Math.floor(Math.random() * 11);
  const dev = Math.floor(Math.random() * 11);
  const npc = Math.floor(Math.random() * 11);

  // DEV COMMENT
  let devComment;
  if (dev >= 8) devComment = "💻 Potential menace to society";
  else if (dev >= 5) devComment = "🧠 Knows what they're doing (sometimes)";
  else devComment = "📄 console.log merchant";

  // CRINGE COMMENT
  let cringeComment;
  if (cringe >= 8) cringeComment = "🤡 Physical damage";
  else if (cringe >= 5) cringeComment = "😬 Mildly painful";
  else cringeComment = "😎 Surprisingly chill";

  return msg.reply({
    embeds: [
      {
        title: "📊 Nexon Rate",
        description:
          `👤 **User:** ${target}\n\n` +
          `🧠 **IQ:** ${iq}/10\n` +
          `🤡 **Cringe:** ${cringe}/10\n` +
          `💻 **Dev Skill:** ${dev}/10\n` +
          `🧍 **NPC Energy:** ${npc}/10\n\n` +
          `${devComment}\n${cringeComment}`,
        color: 0xff5555,
        footer: {
          text: "Results are 100% accurate (trust me bro)",
        },
      },
    ],
  });
} if (content.startsWith(`${PREFIX} dice`)) {
  const args = content.split(" ");
  const guess = parseInt(args[2]);
  const bet = parseInt(args[3]);

  if (isNaN(guess) || isNaN(bet)) {
    return msg.reply("❌ Usage: `nexon dice <number> <bet>`");
  }

  if (guess < 0 || guess > 100) {
    return msg.reply("❌ Number must be between 0 and 100.");
  }

  if (bet <= 0 || bet > 250000) {
    return msg.reply("❌ Bet must be between 1 and 250,000.");
  }

  const botNumber = Math.floor(Math.random() * 101);
  const diff = Math.abs(botNumber - guess);

  let multiplier = 0;

  if (diff === 0) multiplier = 10;
  else if (diff === 1) multiplier = 6;
  else if (diff === 2) multiplier = 4.5;
  else if (diff === 3) multiplier = 3.5;
  else if (diff === 4) multiplier = 2.8;
  else if (diff === 5) multiplier = 2.2;
  else if (diff <= 7) multiplier = 1.8;
  else if (diff <= 9) multiplier = 1.5;
  else if (diff === 10) multiplier = 1.2;
  else if (diff <= 15) multiplier = 0.8;
  else if (diff <= 20) multiplier = 0.5;

  let winAmount = 0;

  if (multiplier > 0) {
    winAmount = Math.floor(bet * multiplier);
    // 👉 burada wallet'a ekliyorsun
    // user.cash += winAmount;
  }

  msg.reply(
`🎲 **Nexon Dice**
Bot number: **${botNumber}**
Your guess: **${guess}**
Difference: **${diff}**
Bet: **${bet}**

${multiplier > 0
  ? `✅ You won x${multiplier}\n💰 Added: ${winAmount}`
  : "❌ You lost"}`
  )
}
// ===== RARE WORK SYSTEM =====

if (!DB.workCooldown) DB.workCooldown = {};

if (content === `${PREFIX} work`) {

  ensureUser(msg.author.id);

  const cooldown = DB.workCooldown[msg.author.id] || 0;

  // 5 second cooldown
  if (Date.now() < cooldown) {
    const remaining = Math.ceil((cooldown - Date.now()) / 1000);
    return msg.reply(`⏳ Wait **${remaining} seconds** before working again.`);
  }

  // JOB TIERS
  const normalJobs = [
    { text: "cleaned airplanes ✈️", min: 1500, max: 3500 },
    { text: "delivered pizzas 🍕", min: 1200, max: 3000 },
    { text: "worked as cashier 🧾", min: 1400, max: 3200 },
    { text: "washed cars 🚗", min: 1300, max: 3100 },
    { text: "walked dogs 🐕", min: 1500, max: 3300 }
  ];

  const rareJobs = [
    { text: "fixed a big server outage 💻", min: 6000, max: 9000 },
    { text: "repaired a jet engine 🔧", min: 6500, max: 9500 },
    { text: "coded an app for a company 📱", min: 7000, max: 10000 },
    { text: "saved a business project 📊", min: 6000, max: 9200 }
  ];

  const legendaryJobs = [
    { text: "won a programming competition 🏆", min: 15000, max: 20000 },
    { text: "found a critical security bug 🐛", min: 16000, max: 21000 },
    { text: "helped launch a rocket 🚀", min: 17000, max: 23000 },
    { text: "became CEO for a day 👑", min: 18000, max: 25000 }
  ];

  let category = "normal";
  let jobList = normalJobs;

  const chance = Math.random();

  if (chance < 0.05) {
    category = "legendary";
    jobList = legendaryJobs;
  } else if (chance < 0.20) {
    category = "rare";
    jobList = rareJobs;
  }

  const job = jobList[Math.floor(Math.random() * jobList.length)];

  const pay = Math.floor(
    Math.random() * (job.max - job.min) + job.min
  );

  DB.money[msg.author.id] += pay;

  // set cooldown (5 seconds)
  DB.workCooldown[msg.author.id] = Date.now() + 5 * 1000;

  saveDB();

  let message = `💼 You ${job.text}\n💰 Earned: **${pay} nexos**`;

  if (category === "rare") {
    message = `✨ RARE JOB!\n` + message;
  }

  if (category === "legendary") {
    message = `🌟 LEGENDARY JOB!!! 🌟\n` + message;
  }

  return msg.reply(message);
}
// ===== UPDATED EMBED HELP MENU =====

const { EmbedBuilder } = require("discord.js");

if (content === `${PREFIX} help`) {

  const embed = new EmbedBuilder()
    .setTitle("📘 NEXON BOT HELP MENU")
    .setDescription("Use: **nexon help <category>**")
    .addFields(
      { name: "🎮 Games", value: "nexon help games", inline: true },
      { name: "💰 Economy", value: "nexon help economy", inline: true },
      { name: "😄 Fun", value: "nexon help fun", inline: true },
      { name: "📊 Crypto", value: "nexon help crypto", inline: true },
      { name: "🎰 Crypto Games", value: "nexon help cryptogames", inline: true },
      { name: "🔧 Admin", value: "nexon help admin", inline: true }
    )
    .setFooter({ text: `Prefix: ${PREFIX}` });

  return msg.reply({ embeds: [embed] });
}

// ----- UPDATED GAMES HELP -----
if (content === `${PREFIX} help games`) {

  const embed = new EmbedBuilder()
    .setTitle("🎮 Game Commands")
    .setDescription(
      "**🎰 Slot Machine**\n" +
      "nexon slot <bet>\n\n" +

      "**🪙 Coinflip**\n" +
      "nexon coinflip <heads/tails> <bet>\n\n" +

      "**📈 Market Game**\n" +
      "nexon market <up | down> <bet>\n\n" +

      "**🎡 Roulette**\n" +
      "nexon roulette <colour | number> <bet>\n\n" +

      "Risk your nexos and win big!"
    );

  return msg.reply({ embeds: [embed] });
}

// ----- UPDATED ECONOMY HELP -----
if (content === `${PREFIX} help economy`) {

  const embed = new EmbedBuilder()
    .setTitle("💰 Economy Commands")
    .setDescription(
      "**Balance Commands**\n" +
      "nexon cash – view wallet balance\n" +
      "nexon bank – view bank balance\n\n" +

      "**Earning Commands**\n" +
      "nexon work – earn random nexos (1 hour cooldown)\n\n" +

      "**Risky Commands**\n" +
      "nexon rob <@user> – try to steal nexos\n\n" +

      "Manage your money wisely!"
    );

  return msg.reply({ embeds: [embed] });
}

// ----- FUN HELP -----
if (content === `${PREFIX} help fun`) {

  const embed = new EmbedBuilder()
    .setTitle("😄 Fun Commands")
    .setDescription(
      "nexon say <message> – make the bot repeat text\n\n" +
      "nexon roast <@user> – roast someone\n\n" +
      "nexon rate <@user> – rate a user randomly"
    );

  return msg.reply({ embeds: [embed] });
}

// ----- CRYPTO HELP -----
if (content === `${PREFIX} help crypto`) {

  const embed = new EmbedBuilder()
    .setTitle("📊 Crypto System")
    .setDescription(
      "nexon crypto – view crypto prices\n\n" +
      "nexon cbuy <coin> <amount> – buy crypto\n\n" +
      "nexon csell <coin> <amount> – sell crypto\n\n" +
      "nexon cwallet – view your crypto wallet"
    );

  return msg.reply({ embeds: [embed] });
}

// ----- CRYPTO GAMES HELP -----
if (content === `${PREFIX} help cryptogames`) {

  const embed = new EmbedBuilder()
    .setTitle("🎰 Crypto Games")
    .setDescription(
      "**Important:** These games require:\n" +
      "- Money in your BANK\n" +
      "- The crypto coin in your wallet\n\n" +

      "**Crypto Wheel**\n" +
      "nexon cwheel <coin> <amount>\n\n" +

      "**Mystery Game**\n" +
      "nexon mystery <amount> <amount>\n\n" +

      "High risk – high reward!"
    );

  return msg.reply({ embeds: [embed] });
}

// ----- ADMIN HELP -----
if (content === `${PREFIX} help admin`) {

  const embed = new EmbedBuilder()
    .setTitle("🔧 Admin Commands")
    .setDescription(
      "**Economy Management**\n\n" +

      "💰 Balance Control\n" +
      "nexon set <@user> <amount>\n\n" +

      "🏦 Bank Management\n" +
      "nexon bankadd <@user> <amount>\n" +
      "nexon bankremove <@user> <amount>\n\n" +

      "⏱️ Cooldown Control\n" +
      "nexon resetcooldown <@user>\n\n" +

      "🎲 Luck System\n" +
      "nexon luck <@user> <minutes> <multiplier>\n\n" +

      "💸 Direct Give\n" +
      "nexon give <@user> <amount>\n\n" +

      "⚠ All commands require admin role."
    )
    .setFooter({ text: "Nexon Admin Panel" });

  return msg.reply({ embeds: [embed] });
}

// ===== FULL ADMIN COMMAND SYSTEM =====

// Permission helper (uses your already existing ADMIN_PANEL_ROLE_ID from .env)
function hasAdmin(member) {
  return member.roles.cache.has(process.env.ADMIN_PANEL_ROLE_ID);
}

// Role ID-only permission function for give/luck
function hasAdminPanelRole(member) {
  return member.roles.cache.has(process.env.ADMIN_PANEL_ROLE_ID);
}

// ----- SET BALANCE -----
if (content.startsWith(`${PREFIX} set`)) {
  if (!hasAdmin(msg.member)) return msg.reply("❌ Admin only command.");

  const target = msg.mentions.users.first();
  const amount = parseInt(msg.content.split(" ")[3]);

  if (!target || isNaN(amount))
    return msg.reply("❌ Usage: nexon set <@user> <amount>");

  ensureUser(target.id);
  DB.money[target.id] = amount;
  saveDB();

  return msg.reply(`✅ Set **${target.username}** balance to **${amount} nexos**`);
}

// ----- BANK ADD -----
if (content.startsWith(`${PREFIX} bankadd`)) {
  if (!hasAdmin(msg.member)) return msg.reply("❌ Admin only command.");

  const target = msg.mentions.users.first();
  const amount = parseInt(msg.content.split(" ")[3]);

  if (!target || isNaN(amount))
    return msg.reply("❌ Usage: nexon bankadd <@user> <amount>");

  ensureUser(target.id);
  if (!DB.bank[target.id]) DB.bank[target.id] = 0;
  DB.bank[target.id] += amount;
  saveDB();

  return msg.reply(`🏦 Added **${amount} nexos** to **${target.username}** bank`);
}

// ----- BANK REMOVE -----
if (content.startsWith(`${PREFIX} bankremove`)) {
  if (!hasAdmin(msg.member)) return msg.reply("❌ Admin only command.");

  const target = msg.mentions.users.first();
  const amount = parseInt(msg.content.split(" ")[3]);

  if (!target || isNaN(amount))
    return msg.reply("❌ Usage: nexon bankremove <@user> <amount>");

  ensureUser(target.id);
  if (!DB.bank[target.id]) DB.bank[target.id] = 0;
  DB.bank[target.id] -= amount;

  if (DB.bank[target.id] < 0) DB.bank[target.id] = 0;
  saveDB();

  return msg.reply(`🏦 Removed **${amount} nexos** from **${target.username}** bank`);
}


// ----- RESET WORK COOLDOWN -----
if (content.startsWith(`${PREFIX} resetcooldown`)) {
  if (!hasAdmin(msg.member)) return msg.reply("❌ Admin only command.");

  const target = msg.mentions.users.first();
  if (!target) return msg.reply("❌ Usage: nexon resetcooldown <@user>");

  DB.workCooldown[target.id] = 0;
  saveDB();

  return msg.reply(`⏱️ Work cooldown reset for **${target.username}**`);
}

// ----- NEXON GIVE (ROLE ID ONLY) -----
if (content.startsWith(`${PREFIX} give`)) {
  if (!hasAdminPanelRole(msg.member))
    return msg.reply("❌ You don't have permission to use this command.");

  const args = msg.content.split(" ");
  const target = msg.mentions.users.first();
  const amount = parseInt(args[3]);

  if (!target || isNaN(amount))
    return msg.reply("❌ Usage: `nexon give <@user> <amount>`");

  if (amount <= 0) return msg.reply("❌ Amount must be greater than 0.");

  ensureUser(target.id);
  if (!DB.money[target.id]) DB.money[target.id] = 0;
  DB.money[target.id] += amount;
  saveDB();

  return msg.reply(`✅ Gave **${amount}** skycoin to <@${target.id}>`);
}
// ----- NEXON LUCK (ROLE ID ONLY, @everyone SUPPORT) -----
if (content.startsWith(`${PREFIX} luck`)) {
  if (!hasAdminPanelRole(msg.member))
    return msg.reply("❌ You don't have permission to use this command.");

  const args = msg.content.split(" ");
  const minutes = parseInt(args[3]);
  const multiplier = parseFloat(args[4]);

  if (isNaN(minutes) || isNaN(multiplier))
    return msg.reply("❌ Usage: `nexon luck <@user/@everyone> <minutes> <multiplier>`");

  if (minutes < 0 || multiplier <= 0)
    return msg.reply("❌ Minutes and multiplier must be valid positive numbers.");

  const expires = minutes === 0 ? 0 : Date.now() + minutes * 60 * 1000;

  // Check if @everyone was mentioned
  if (msg.mentions.everyone) {
    msg.guild.members.cache.forEach(member => {
      if (member.user.bot) return; // skip bots
      ensureUser(member.id);
      if (!DB.tempLuck) DB.tempLuck = {};
      DB.tempLuck[member.id] = { mult: multiplier, expires, mode: "all" };
    });

    saveDB();
    return msg.reply(
      `✨ Gave **${multiplier}x luck** to **everyone** for **${minutes} minutes**`
    );
  }

  // Single user
  const target = msg.mentions.users.first();
  if (!target) return msg.reply("❌ You must mention a user or use @everyone");

  ensureUser(target.id);
  if (!DB.tempLuck) DB.tempLuck = {};
  DB.tempLuck[target.id] = { mult: multiplier, expires, mode: "all" };
  saveDB();

  return msg.reply(
    `✨ Gave **${multiplier}x luck** to <@${target.id}> for **${minutes} minutes**`
  );
}


// ===== UNIVERSAL PREFIX COMMANDS ([$PREFIX] STYLE) =====

// ---- BANK ----
if (content === `${PREFIX} bank`) {

  const bank = DB.bank[msg.author.id] || 0;

  return msg.reply(`🏦 Bank Balance
User: ${msg.author.username}
Balance: ${bank.toLocaleString()}`);
}

// ---- CASH ----
if (content === `${PREFIX} cash`) {

  const money = DB.money[msg.author.id] || 0;

  return msg.reply(`💵 Wallet Balance
User: ${msg.author.username}
Cash: ${money.toLocaleString()}`);
}

// ---- SLOT ----
if (content.startsWith(`${PREFIX} slot`)) {

  const args = content.split(" ");
  const bet = parseInt(args[2]);

  if (!bet || bet <= 0)
    return msg.reply("❌ Usage: nexon slot <bet>");

  if ((DB.money[msg.author.id] || 0) < bet)
    return msg.reply("❌ You don't have enough money.");

  const win = Math.random() < 0.4;

  if (win) {
    DB.money[msg.author.id] += bet;
    saveDB();

    return msg.reply(`🎰 SLOT WIN!
You won ${bet.toLocaleString()} coins!`);
  } else {
    DB.money[msg.author.id] -= bet;
    saveDB();

    return msg.reply(`🎰 SLOT LOST!
You lost ${bet.toLocaleString()} coins.`);
  }
}

// ---- COINFLIP ----
if (content.startsWith(`${PREFIX} coinflip`)) {

  const args = content.split(" ");

  const side = args[2]?.toLowerCase();
  const bet = parseInt(args[3]);

  if (!side || !["heads", "tails"].includes(side))
    return msg.reply("❌ Usage: nexon coinflip <heads/tails> <bet>");

  if (!bet || bet <= 0)
    return msg.reply("❌ Invalid bet amount.");

  if ((DB.money[msg.author.id] || 0) < bet)
    return msg.reply("❌ You don't have enough money.");

  const result = Math.random() < 0.5 ? "heads" : "tails";

  if (side === result) {
    DB.money[msg.author.id] += bet;
    saveDB();

    return msg.reply(
`🪙 Coinflip Result: ${result.toUpperCase()}
🎉 You won ${bet.toLocaleString()} coins!`
    );

  } else {
    DB.money[msg.author.id] -= bet;
    saveDB();

    return msg.reply(
`🪙 Coinflip Result: ${result.toUpperCase()}
💀 You lost ${bet.toLocaleString()} coins.`
    );
  }
}
// ===== OWNER CHECK (USING .env VARIABLES) =====
function isOwner(user) {
  return user.id === process.env.OWNER_ID || user.id === process.env.CO_OWNER_ID;
}

// ===== CLEAR COMMAND (OWNER + CO-OWNER ONLY) =====
if (content.startsWith(`${PREFIX} clear`)) {

  if (!isOwner(msg.author))
    return msg.reply("❌ Only bot owner and co-owner can use this command.");

  const args = content.split(" ");
  const amount = parseInt(args[2]);

  if (!amount || amount <= 0)
    return msg.reply("❌ Usage: nexon clear <amount>");

  if (amount > 1200)
    return msg.reply("❌ Maximum allowed is 1200 messages at once.");

  await msg.delete().catch(() => {});

  let remaining = amount;
  let totalDeleted = 0;

  try {
    while (remaining > 0) {
      const toDelete = remaining > 100 ? 100 : remaining;

      const deleted = await msg.channel.bulkDelete(toDelete, true);

      totalDeleted += deleted.size;
      remaining -= deleted.size;

      if (deleted.size < toDelete) break;
    }

    const confirm = await msg.channel.send(
      `🧹 Successfully cleared **${totalDeleted}** messages.`
    );

    setTimeout(() => confirm.delete().catch(() => {}), 5000);

  } catch (err) {
    msg.channel.send("❌ I need Manage Messages permission!");
  }
}
function getNextDayTime(dayOfWeek, hour) {
  const now = new Date();

  const result = new Date();
  result.setHours(hour, 0, 0, 0);

  const currentDay = now.getDay();
  let daysUntil = dayOfWeek - currentDay;

  if (daysUntil < 0 || (daysUntil === 0 && now > result)) {
    daysUntil += 7;
  }

  result.setDate(now.getDate() + daysUntil);

  return Math.floor(result.getTime() / 1000);
}



// ======================= SNAP SYSTEM =======================

require("dotenv").config();

// ===== OWNER CHECK =====
const OWNER_ID = process.env.OWNER_ID || "";
const CO_OWNER_ID = process.env.CO_OWNER_ID || "";

function isSnapOwner(userId) {
  return userId === OWNER_ID || userId === CO_OWNER_ID;
}

// ===== SAFETY INIT =====
DB.snap ??= { active: false, timer: null };
DB.tempLuck ??= {};

DB.cashMultiplier ??= 1;
DB.bankMultiplier ??= 1;
DB.slotMultiplier ??= 1;
DB.coinMultiplier ??= 1;
DB.workMultiplier ??= 1;
DB.marketMultiplier ??= 1;
DB.cooldownReduction ??= 1;

DB.jackpotMode ??= false;
DB.riskMode ??= false;
DB.marketChaos ??= false;
DB.inflationMode ??= false;
DB.deflationMode ??= false;
DB.ultraMode ??= false;
DB.chaosMode ??= false;
DB.highRisk ??= false;
DB.safeMode ??= false;

// ===== RESET FUNCTION =====
function resetSnap() {
  DB.snap.active = false;
  if (DB.snap.timer) clearTimeout(DB.snap.timer);

  DB.cashMultiplier = 1;
  DB.bankMultiplier = 1;
  DB.slotMultiplier = 1;
  DB.coinMultiplier = 1;
  DB.workMultiplier = 1;
  DB.marketMultiplier = 1;
  DB.cooldownReduction = 1;

  DB.jackpotMode = false;
  DB.riskMode = false;
  DB.marketChaos = false;
  DB.inflationMode = false;
  DB.deflationMode = false;
  DB.ultraMode = false;
  DB.chaosMode = false;
  DB.highRisk = false;
  DB.safeMode = false;

  DB.tempLuck = {};

  saveDB();
}

// ===== LUCK HELPER =====
function applyLuck(mult, expires) {
  Object.keys(DB.users).forEach(id => {
    DB.tempLuck[id] = { mult, expires, mode: "all" };
  });
}

// ===== 30 EVENTS =====
const SNAP_EVENTS = {

  cashx2:{name:"Cash x2",emoji:"💸",effect:()=>DB.cashMultiplier=2},
  cashx3:{name:"Cash x3",emoji:"💰",effect:()=>DB.cashMultiplier=3},
  cashx5:{name:"Cash x5",emoji:"🔥",effect:()=>DB.cashMultiplier=5},

  bankx2:{name:"Bank x2",emoji:"🏦",effect:()=>DB.bankMultiplier=2},
  bankx3:{name:"Bank x3",emoji:"🏦",effect:()=>DB.bankMultiplier=3},

  slotx2:{name:"Slot x2",emoji:"🎰",effect:()=>DB.slotMultiplier=2},
  slotx3:{name:"Slot x3",emoji:"🎰",effect:()=>DB.slotMultiplier=3},
  jackpotmode:{name:"Jackpot Mode",emoji:"💎",effect:()=>DB.jackpotMode=true},

  coinx2:{name:"Coinflip x2",emoji:"🎲",effect:()=>DB.coinMultiplier=2},
  coinx3:{name:"Coinflip x3",emoji:"🎲",effect:()=>DB.coinMultiplier=3},
  riskmode:{name:"Risk Mode",emoji:"⚠️",effect:()=>DB.riskMode=true},

  workx2:{name:"Work x2",emoji:"🛠",effect:()=>DB.workMultiplier=2},
  workx3:{name:"Work x3",emoji:"🛠",effect:()=>DB.workMultiplier=3},

  marketx2:{name:"Market x2",emoji:"📈",effect:()=>DB.marketMultiplier=2},
  marketx4:{name:"Market x4",emoji:"📊",effect:()=>DB.marketMultiplier=4},
  marketchaos:{name:"Market Chaos",emoji:"🌀",effect:()=>DB.marketChaos=true},

  luck50:{name:"50x Luck",emoji:"🍀",effect:(e)=>applyLuck(50,e)},
  luck100:{name:"100x Luck",emoji:"🍀",effect:(e)=>applyLuck(100,e)},
  luck250:{name:"250x Luck",emoji:"🍀",effect:(e)=>applyLuck(250,e)},
  luck500:{name:"500x Luck",emoji:"🍀",effect:(e)=>applyLuck(500,e)},
  godluck:{name:"1000x God Luck",emoji:"🌟",effect:(e)=>applyLuck(1000,e)},

  inflation:{name:"Inflation Mode",emoji:"💹",effect:()=>DB.inflationMode=true},
  deflation:{name:"Deflation Mode",emoji:"📉",effect:()=>DB.deflationMode=true},
  ultramode:{name:"Ultra Mode",emoji:"🌌",effect:()=>DB.ultraMode=true},
  chaosmode:{name:"Chaos Mode",emoji:"🌪",effect:()=>DB.chaosMode=true},

  cooldownhalf:{name:"Half Cooldowns",emoji:"⏳",effect:()=>DB.cooldownReduction=0.5},
  nocooldown:{name:"No Cooldowns",emoji:"⚡",effect:()=>DB.cooldownReduction=0},

  superluck:{name:"Super Luck 750x",emoji:"🍀",effect:(e)=>applyLuck(750,e)},
  highrisk:{name:"High Risk Mode",emoji:"🔥",effect:()=>DB.highRisk=true},
  safeguard:{name:"Safe Mode",emoji:"🛡",effect:()=>DB.safeMode=true}
};

// ===== LEVEL PRESETS =====
const SNAP_LEVELS = {
  1: ["cashx2","luck100","slotx2","coinx2","workx2"],
  2: ["cashx3","luck500","slotx3","coinx3","workx3","marketx2","bankx2","riskmode"],
  3: Object.keys(SNAP_EVENTS)
};

// ======================= COMMAND =======================

if (content.startsWith(`${PREFIX} snap`)) {

  if (!isSnapOwner(msg.author.id))
    return msg.reply("❌ Only Owner or Co-Owner can use snap.");

  const args = content.split(" ").slice(2);

  // ===== SNAP STOP =====
  if (args[0] === "stop") {

    if (!DB.snap.active)
      return msg.reply("⚠ No active snap to stop.");

    resetSnap();
    return msg.channel.send("🛑 Snap forcefully stopped.");
  }

  // ===== SNAP LIST =====
  if (args[0] === "list") {
    let text = "**🌀 SNAP EVENTS LIST**\n\n";
    Object.keys(SNAP_EVENTS).forEach(key=>{
      const ev = SNAP_EVENTS[key];
      text += `${ev.emoji} ${ev.name}\n➜ \`${key}\`\n\n`;
    });
    return msg.channel.send(text);
  }

  if (DB.snap.active)
    return msg.reply("⚡ A snap is already active.");

  if (!args.length)
    return msg.reply("Usage: snap 1|2|3 [minutes] OR snap custom event1 event2 [minutes]");

  let selected = [];
  let minutes = 5;

  if (["1","2","3"].includes(args[0])) {
    selected = SNAP_LEVELS[args[0]];
    if (args[1] && !isNaN(args[1]))
      minutes = Math.max(1, Math.min(60, parseInt(args[1])));
  }

  else if (args[0] === "custom") {

    let possibleTime = args[args.length - 1];
    if (!isNaN(possibleTime)) {
      minutes = Math.max(1, Math.min(60, parseInt(possibleTime)));
      args.pop();
    }

    args.slice(1).forEach(e=>{
      if (SNAP_EVENTS[e]) selected.push(e);
    });

    if (!selected.length)
      return msg.reply("❌ No valid events selected.");
  }

  else return msg.reply("❌ Invalid snap type.");

  // ===== START SNAP =====
  DB.snap.active = true;
  const expires = Date.now() + (minutes * 60000);

  let mutationText = "";
  selected.forEach(e=>{
    const ev = SNAP_EVENTS[e];
    mutationText += `${ev.emoji} ${ev.name}\n`;
    ev.effect(expires);
  });

  msg.channel.send(
    `⚡ ${msg.author} just snapped ⚡\n\n` +
    `⏳ Duration: ${minutes} minutes\n\n` +
    `💥 Active Mutations:\n` +
    mutationText
  );

  DB.snap.timer = setTimeout(()=>{
    resetSnap();
    msg.channel.send("🕒 Snap mutations faded...");
  }, minutes * 60000);

  saveDB();
}

// ======================= END SNAP =======================




// ===============================
// GRANDOM
// Usage: nexon grandom <amount> <luckyUsers>
// ===============================

if (content.startsWith(`${PREFIX} grandom `)) {

  if (message.author.id !== OWNER_ID && message.author.id !== CO_OWNER_ID)
    return message.reply("Not authorized.");

  const args = content.split(" ");
  const moneyAmount = parseInt(args[1]);
  const luckyUsers = parseInt(args[2]);

  if (!moneyAmount || moneyAmount <= 0)
    return message.reply("Invalid money amount.");

  if (!luckyUsers || luckyUsers <= 0)
    return message.reply("Invalid number of lucky users.");

  const members = message.guild.members.cache
    .filter(m => !m.user.bot)
    .map(m => m.user.id);

  if (members.length === 0)
    return message.reply("No valid users found.");

  if (luckyUsers > members.length)
    return message.reply(`Only ${members.length} users available.`);

  const shuffled = members.sort(() => 0.5 - Math.random());
  const winners = shuffled.slice(0, luckyUsers);

  let resultText = `🌪 GLOBAL MONEY DROP 🌪\n\n`;

  winners.forEach(userId => {
    getUserSafe(userId);
    DB.users[userId].money += moneyAmount;
    resultText += `💎 <@${userId}> received ${moneyAmount.toLocaleString()}\n`;
  });

  message.channel.send(resultText);
}



if (content === `${PREFIX} event`) {

  // 3 = Wednesday, 6 = Saturday (JS day numbers)
  const event1 = getNextDayTime(3, 16); // Wednesday 16:00
  const event2 = getNextDayTime(6, 18); // Saturday 18:00

  // Earlybird = 1 hour before main event
  const early1 = event1 - 3600;
  const early2 = event2 - 3600;

  const embed = new EmbedBuilder()
    .setTitle("🚨 NEXON HUB – ADMIN ABUSE EVENTS 🚨")
    .setDescription(
      "Times below automatically show in **YOUR local time**!\n\n" +

      "🟣 🟪 **NEXOSDAY**\n" +
      "📅 Wednesday\n" +
      `🗓 Date: <t:${event1}:D>\n` +
      `⏰ Main Event: <t:${event1}:t>\n` +
      `🕘 Earlybird: <t:${early1}:t>\n` +
      `🕒 Full: <t:${event1}:F>\n` +
      "😈 Admin Abuse\n\n" +

      "🟠 🔶 **NEXOSATURDAY**\n" +
      "📅 Saturday\n" +
      `🗓 Date: <t:${event2}:D>\n` +
      `⏰ Main Event: <t:${event2}:t>\n` +
      `🕘 Earlybird: <t:${early2}:t>\n` +
      `🕒 Full: <t:${event2}:F>\n` +
      "😈 Admin Abuse"
    )
    .setFooter({ text: "Times are automatically localized by Discord" });

  return msg.reply({ embeds: [embed] });
}


});

console.log("MESSAGECREATE FINISHED");
console.log("ALL THE PANELS LOADED");

client.on("interactionCreate", async (i) => {

  /* ================= BUTTONS ================= */
  if (i.isButton()) {

    // BUYER LUCK
    if (i.customId === "sky_buyer_luck") {
      awaiting[i.user.id] = {
        action: "adm_luck_assign",
        meta: { mult: 1000, maxMins: 60 }
      };

      return i.reply({
        ephemeral: true,
        content: "Reply with: `<minutes max 60> @user`"
      });
    }

    // BANK DEPOSIT
    if (i.customId === "bank_deposit_ui") {
      awaiting[i.user.id] = { action: "bank_deposit" };
      return i.reply({
        ephemeral: true,
        content: "Reply with the amount you want to **deposit**:"
      });
    }

    // BANK WITHDRAW
    if (i.customId === "bank_withdraw_ui") {
      awaiting[i.user.id] = { action: "bank_withdraw" };
      return i.reply({
        ephemeral: true,
        content: "Reply with the amount you want to **withdraw**:"
      });
    }

    // ADMIN MONEY
    if (i.customId === "sky_admin_money" && isAdmin) {
      awaiting[i.user.id] = {
        action: "givemoney",
        meta: { max: 5_000_000_000_000 }
      };

      return i.reply({
        ephemeral: true,
        content: "Reply with: `@user amount`"
      });
    }

    // BUYER MONEY
    if (i.customId === "sky_buyer_money" && isBuyer) {
      awaiting[i.user.id] = {
        action: "givemoney",
        meta: { max: 15_000_000_000 }
      };

      return i.reply({
        ephemeral: true,
        content: "Reply with: `@user amount`"
      });
    }

    // LUCK BUTTONS (add_luck_btn_*)
    if (i.customId.startsWith("adm_luck_btn_")) {
      const mult = parseInt(i.customId.replace("adm_luck_btn_", ""), 10);

      awaiting[i.user.id] = {
        action: "adm_luck_assign",
        meta: { mult, mode: null }
      };

      return i.reply({
        ephemeral: true,
        content: `Selected **${mult}x** luck. Now reply with: \`<minutes (0 = permanent)> @user\``
      });
    }
  }

  /* ================= SELECT MENUS ================= */
  if (i.isStringSelectMenu()) {

    // ADMIN LUCK MODE
    if (i.customId === "sky_admin_luck_mode_select") {
      awaiting[i.user.id] = {
        action: "adm_luck_mode",
        meta: { mode: i.values[0] }
      };

      return i.reply({
        ephemeral: true,
        content: "Luck mode selected."
      });
    }

    // ADMIN LUCK NULL
    if (i.customId === "sky_admin_luck_null_select") {
      awaiting[i.user.id] = {
        action: "adm_luck_assign",
        meta: { mode: null }
      };

      return i.reply({
        ephemeral: true,
        content: "Reply with: `<minutes (0 = permanent)> @user`"
      });
    }

    // BUYER LUCK SELECT
    if (i.customId === "sky_buyer_luck_select") {
      const mult = Math.min(parseInt(i.values[0], 10), 500);

      awaiting[i.user.id] = {
        action: "adm_luck_assign",
        meta: { mult }
      };

      return i.reply({
        ephemeral: true,
        content: "Reply with: `<minutes max 60> @user`"
      });
    }
  }

});

console.log("[SKY] Admin & Buyers panels loaded (FINAL).");
/* messageCreate listener - used for admin text flows */
client.on("messageCreate", async (msg) => {
  if (msg.author.bot) return;
  const flow = awaiting[msg.author.id];
  if (!flow) return;
  try {
    const parts = msg.content.trim().split(/\s+/);
    if (flow.action === "bank_deposit") {
      const amountStr = parts[0].replace(/,/g, "").replace(/[^0-9]/g, "");
      const amount = parseInt(amountStr, 10);
      if (isNaN(amount) || amount <= 0 || (DB.money[msg.author.id] || 0) < amount) {
        return msg.reply("❌ Invalid amount or insufficient funds in wallet.");
      }
      DB.money[msg.author.id] -= amount;
      DB.bank[msg.author.id] = (DB.bank[msg.author.id] || 0) + amount;
      saveDB();
      delete awaiting[msg.author.id];
      return msg.reply(`✅ Deposited **${fmt(amount)}** skycoin! Wallet: ${fmt(DB.money[msg.author.id])}, Bank: ${fmt(DB.bank[msg.author.id])}`);
    }
    if (flow.action === "bank_withdraw") {
      const amountStr = parts[0].replace(/,/g, "").replace(/[^0-9]/g, "");
      const amount = parseInt(amountStr, 10);
      if (isNaN(amount) || amount <= 0 || (DB.bank[msg.author.id] || 0) < amount) {
        return msg.reply("❌ Invalid amount or insufficient funds in bank.");
      }
      DB.bank[msg.author.id] -= amount;
      DB.money[msg.author.id] = (DB.money[msg.author.id] || 0) + amount;
      saveDB();
      delete awaiting[msg.author.id];
      return msg.reply(`✅ Withdrawn **${fmt(amount)}** skycoin! Wallet: ${fmt(DB.money[msg.author.id])}, Bank: ${fmt(DB.bank[msg.author.id])}`);
    }
    if (flow.action === "givemoney") {
      const mention = msg.mentions.users.first();
      let amountStr = parts[parts.length - 1].replace(/,/g, "").replace(/[^0-9]/g, "");
      let amount = parseInt(amountStr, 10);
      if (!mention || isNaN(amount)) return msg.reply("Usage: @user amount");
      
      const isSlashAdmin = !!flow.meta?.isSlash;
      const max = isSlashAdmin ? Infinity : (flow.meta?.max || 500000);
      if (amount > max) amount = max;

      DB.money[mention.id] = (DB.money[mention.id] || 0) + amount;
      saveDB();
      delete awaiting[msg.author.id];
      return msg.reply(`Gave ${fmt(amount)} to ${mention.tag}${isSlashAdmin ? "" : " (Capped at " + fmt(max) + ")"}`);
    }
    if (flow.action === "reset") {
      const mention = msg.mentions.users.first();
      if (!mention) {
        delete awaiting[msg.author.id];
        return msg.reply("Mention user");
      }
      const u = mention.id;
       
      // ===== COMPREHENSIVE RESET =====

// Economy
DB.money[u] = 0;
DB.bank[u] = 0;
DB.credit[u] = 0;
DB.creditOwed[u] = 0;
DB.creditDeadline[u] = 0;
DB.lastDaily[u] = 0;
DB.lastCreditTake[u] = 0;

// Boosts
DB.userBoosts[u] = { luck: 1, cash: 1 };
if (DB.tempLuck && DB.tempLuck[u]) delete DB.tempLuck[u];
if (DB.creditBlockUntil) delete DB.creditBlockUntil[u];

// Crypto
if (DB.cryptoWallets) delete DB.cryptoWallets[u];
if (DB.cryptoHoldings) delete DB.cryptoHoldings[u];

// Company
if (DB.companies) delete DB.companies[u];

// Re-init user safely
ensureUser(u);

// Save
saveDB();

delete awaiting[msg.author.id];
return msg.reply(`✅ **Fully Reset ${mention.tag}**\nAll systems wiped.`);
      delete awaiting[msg.author.id];
      return msg.reply(`✅ **Fully Reset ${mention.tag}**. All money, bank, credit, and luck have been cleared.`);
    }
    if (flow.action === "view") {
      const mention = msg.mentions.users.first();
      if (!mention) {
        delete awaiting[msg.author.id];
        return msg.reply("Mention user");
      }
      const u = mention.id;
      ensureUser(u);
      const boosts = DB.userBoosts[u] || { luck: 1, cash: 1 };
      delete awaiting[msg.author.id];
      return msg.reply(
        `${mention.tag} — Wallet: ${fmt(DB.money[u] || 0)} Bank: ${fmt(DB.bank[u] || 0)} Luck x${boosts.luck} Cash x${boosts.cash}`,
      );
    }
    if (flow.action === "adm_luck_assign") {
      let minutes = 0;
      let targetUser = msg.mentions.users.first();
      
      // handle minutes target order flexible
      if (!targetUser) {
        delete awaiting[msg.author.id];
        return msg.reply("Mention @user or @everyone");
      }

      if (parts[0].includes("<@")) {
          // @user minutes
          minutes = parseInt(parts[1], 10) || 0;
      } else {
          // minutes @user
          minutes = parseInt(parts[0], 10) || 0;
      }

      if (flow.meta?.maxMins && minutes > flow.meta.maxMins) minutes = flow.meta.maxMins;

      const mult = flow.meta.mult;
      const mode = flow.meta.mode || "all";
      const expires = minutes === 0 ? 0 : Date.now() + minutes * 60 * 1000;

      if (msg.content.includes("@everyone")) {
        // give to all known users in DB
        const ids = Object.keys(DB.money || {});
        for (const tid of ids) {
            DB.tempLuck[tid] = { mult, expires, mode };
        }
        saveDB();
        delete awaiting[msg.author.id];
        return msg.reply(`✅ Luck x${mult} assigned to **EVERYONE** for ${minutes === 0 ? "PERMANENT" : minutes + "m"}`);
      } else {
        DB.tempLuck[targetUser.id] = { mult, expires, mode };
        saveDB();
        delete awaiting[msg.author.id];
        return msg.reply(`✅ Luck x${mult} assigned to ${targetUser.tag} for ${minutes === 0 ? "PERMANENT" : minutes + "m"}`);
      }
    }
  } catch (e) {
    console.error("Prefix flow error", e);
 }
});

/* Interaction handler for admin/other slash cmds */
client.on("interactionCreate", async (interaction) => {
  try {
    // Slash commands
    if (interaction.isChatInputCommand && interaction.isChatInputCommand()) {
      const cmd = interaction.commandName;
      const uid = interaction.user.id;
      ensureUser(uid);

      if (cmd === "rise") {
        let amount = interaction.options.getInteger("amount");
        const allIn = interaction.options.getBoolean("all");
        if (allIn) amount = DB.money[uid];

        if (!amount || amount <= 0)
          return interaction.reply({ content: "Please enter a valid amount!", ephemeral: true });
        
        if (amount > MAX_BET)
          return interaction.reply({ content: `Maximum bet: ${fmt(MAX_BET)} NEXOS`, ephemeral: true });

        if (DB.money[uid] < amount)
          return interaction.reply({ content: "You don't have enough money!", ephemeral: true });

        DB.money[uid] -= amount;
        saveDB();

        let multiplier = 1.0;
        let active = true;
        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId("rise_cashout")
            .setLabel("CASHOUT")
            .setStyle(ButtonStyle.Success),
        );

        const response = await interaction.reply({
          content: `🚀 **RISE**\nMultiplier: **x1.00**\nPotential Winnings: **${fmt(amount)}**`,
          components: [row],
          fetchReply: true,
        });

        const collector = response.createMessageComponentCollector({
          time: 60000,
        });

        const interval = setInterval(async () => {
          if (!active) return;
          const speed = 0.03 + multiplier * 0.01;
multiplier += speed;
          
          // Crash chance logic: 10% chance each second to crash
          if (Math.random() < 0.1) {
            active = false;
            clearInterval(interval);
            collector.stop("crashed");
            await interaction.editReply({
              content: `💥 **CRASHED!**\nMultiplier reached: **x${multiplier.toFixed(2)}**\nYou lost: **${fmt(amount)}** skycoin.`,
              components: [],
            });
            return;
          }

          try {
            await interaction.editReply({
              content: `🚀 **RISE**\nMultiplier: **x${multiplier.toFixed(2)}**\nPotential Winnings: **${fmt(Math.floor(amount * multiplier))}**`,
              components: [row],
            });
          } catch (e) {
            active = false;
            clearInterval(interval);
          }
        }, 350);

        collector.on("collect", async (i) => {
          active = false;
          clearInterval(interval);
          collector.stop("stopped");
          
          const win = Math.floor(amount * multiplier);
          DB.money[uid] += win;
          saveDB();

          await i.update({
            content: `💰 **CASHED OUT!**\nMultiplier: **x${multiplier.toFixed(2)}**\nYou won: **${fmt(win)}** skycoin!`,
            components: [],
          });
        });
      }

// Transfer ownership
if (cmd === "change_owner") {
  // STRICT ACCESS: Only the original ID in env can transfer
  if (uid !== process.env.OWNER_ID) {
    return interaction.reply({ 
      content: "❌ Only the primary bot owner (defined in Replit Secrets) can transfer ownership.", 
      ephemeral: true 
    });
  }
  const target = interaction.options.getUser("user");
  if (!target) return interaction.reply({ content: "❌ Invalid user.", ephemeral: true });

  DB.currentOwner = target.id;
  saveDB();
  
  // Update the global OWNER_ID variable used for checks
  OWNER_ID = target.id; 

  return interaction.reply(`✅ Ownership transferred to **${target.tag}**. They now have full access to the owner panel.`);
}

      // Bank System
      if (cmd === "bank") {
        ensureUser(uid);
        const embed = {
          title: "🏦 SkyBank",
          description: `**Wallet**: ${fmt(DB.money[uid])}\n**Bank**: ${fmt(DB.bank[uid])}\n\nInterest: **1.1x** every 3 days.`,
          color: 0x00ae86,
        };
        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId("bank_deposit_ui").setLabel("Deposit").setStyle(ButtonStyle.Success),
          new ButtonBuilder().setCustomId("bank_withdraw_ui").setLabel("Withdraw").setStyle(ButtonStyle.Danger),
        );
        return interaction.reply({ embeds: [embed], components: [row] });
      }

      if (cmd === "tower") {
          let amount = interaction.options.getInteger("amount");
          const allIn = interaction.options.getBoolean("all");
          if (allIn) amount = DB.money[uid];

          if (!amount || amount <= 0)
            return interaction.reply({ content: "Please enter a valid amount!", ephemeral: true });
          
          if (amount > MAX_BET)
            return interaction.reply({ content: `Maximum bet: ${fmt(MAX_BET)} NEXOS`, ephemeral: true });

          if (DB.money[uid] < amount)
            return interaction.reply({ content: "You don't have enough money!", ephemeral: true });

          DB.money[uid] -= amount;
          saveDB();

          let floor = 1;
          const TOWER_LEVELS = [
            { mult: 1, chance: 0.8 },
            { mult: 1.5, chance: 0.75 },
            { mult: 2.0, chance: 0.7 },
            { mult: 3.0, chance: 0.6 },
            { mult: 5.0, chance: 0.5 },
            { mult: 10.0, chance: 0.4 },
            { mult: 25.0, chance: 0.3 },
            { mult: 50.0, chance: 0.2 },
            { mult: 100.0, chance: 0.1 },
            { label: "TOP", mult: 250.0, chance: 0.05 }
          ];

          const generateTowerMsg = (currentFloor, isGameOver = false, isCashout = false) => {
            let towerStr = "🏢 **TOWER CLIMB**\n\n";
            for (let i = TOWER_LEVELS.length - 1; i >= 0; i--) {
              const level = TOWER_LEVELS[i];
              const prefix = (i + 1 === currentFloor) ? "➡️ " : "⬛ ";
              towerStr += `${prefix} Floor ${i + 1}: **x${level.mult.toFixed(1)}**\n`;
            }
            
            if (isGameOver) {
              towerStr += `\n💥 **CRASHED!** You lost **${fmt(amount)}** skycoin.`;
            } else if (isCashout) {
              const win = Math.floor(amount * TOWER_LEVELS[currentFloor - 1].mult);
              towerStr += `\n💰 **CASHOUT!** You won **${fmt(win)}** skycoin!`;
            } else {
              const currentMult = TOWER_LEVELS[currentFloor - 1].mult;
              towerStr += `\nMultiplier: **x${currentMult.toFixed(1)}**\nPotential: **${fmt(Math.floor(amount * currentMult))}**`;
            }
            return towerStr;
          };

          const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
              .setCustomId(`tower_climb_${interaction.id}`)
              .setLabel("CLIMB ⬆️")
              .setStyle(ButtonStyle.Primary),
            new ButtonBuilder()
              .setCustomId(`tower_cashout_${interaction.id}`)
              .setLabel("CASHOUT 💰")
              .setStyle(ButtonStyle.Success)
          );

          const response = await interaction.reply({
            content: generateTowerMsg(floor),
            components: [row],
            fetchReply: true
          });

          const collector = response.createMessageComponentCollector({
            time: 60000 
          });

          collector.on("collect", async (i) => {
            if (i.customId.startsWith("tower_climb_")) {
              const currentLevel = TOWER_LEVELS[floor - 1];
              const nextLevel = TOWER_LEVELS[floor];
              
              if (!nextLevel) return i.reply({ content: "You're already at the top!", ephemeral: true });

              const successChance = nextLevel.chance * getEffectiveLuck(uid, "tower");
              if (Math.random() < successChance) {
                floor++;
                if (floor === TOWER_LEVELS.length) {
                  const win = Math.floor(amount * TOWER_LEVELS[floor - 1].mult);
                  DB.money[uid] += win;
                  saveDB();
                  collector.stop();
                  return i.update({
                    content: generateTowerMsg(floor, false, true),
                    components: []
                  });
                }
                await i.update({
                  content: generateTowerMsg(floor),
                  components: [row]
                });
              } else {
                collector.stop();
                return i.update({
                  content: generateTowerMsg(floor, true),
                  components: []
                });
              }
            } else if (i.customId.startsWith("tower_cashout_")) {
              const win = Math.floor(amount * TOWER_LEVELS[floor - 1].mult);
              DB.money[uid] += win;
              saveDB();
              collector.stop();
              return i.update({
                content: generateTowerMsg(floor, false, true),
                components: []
              });
            }
          });

          collector.on("end", (collected, reason) => {
            if (reason === "time") {
              interaction.editReply({ components: [] }).catch(() => {});
            }
          });
          return;
      }

      if (cmd === "ping")
        return interaction.reply({
          content: `Pong — ${client.ws.ping}ms`,
          ephemeral: true,
        });

      if (cmd === "cash") {
        const boosts = DB.userBoosts[uid] || { luck: 1, cash: 1 };
        const temp = hasTempLuck(uid)
          ? ` (temp x${DB.tempLuck[uid].mult} until ${new Date(DB.tempLuck[uid].expires).toLocaleString()})`
          : "";
        return interaction.reply({
          content: `Wallet: ${fmt(DB.money[uid] || 0)}\nBank: ${fmt(DB.bank[uid] || 0)}\nLuck x${boosts.luck}${temp}\nCash x${boosts.cash}`,
        });
      }

      if (cmd === "daily") {
        const last = DB.lastDaily[uid] || 0;
        if (Date.now() - last < DAILY_COOLDOWN_MS)
          return interaction.reply({
            content: "Daily already claimed. Please wait until tomorrow!",
            ephemeral: true,
          });
        DB.lastDaily[uid] = Date.now();
        const gain = Math.floor(DAILY_AMOUNT * getCashBoost(uid));
        DB.money[uid] = (DB.money[uid] || 0) + gain;
        saveDB();
        return interaction.reply({
          content: `You claimed ${fmt(gain)} skycoin!`,
        });
      }

      if (cmd === "send") {
        const target = interaction.options.getUser("user");
        let amount = interaction.options.getInteger("amount");
        if (!target || !amount || amount <= 0)
          return interaction.reply({
            content: "Invalid usage",
            ephemeral: true,
          });
        if (DB.money[uid] < amount)
          return interaction.reply({
            content: "Not enough money",
            ephemeral: true,
          });
        if (amount > SEND_DAILY_LIMIT) amount = SEND_DAILY_LIMIT;
        DB.money[uid] -= amount;
        DB.money[target.id] = (DB.money[target.id] || 0) + amount;
        saveDB();
        return interaction.reply({
          content: `Sent ${fmt(amount)} to ${target.tag}`,
        });
      }

      if (cmd === "credit") {
        const amount = interaction.options.getInteger("amount");
        if (!amount || amount <= 0)
          return interaction.reply({
            content: "Invalid amount",
            ephemeral: true,
          });
        if (amount > CREDIT_MAX)
          return interaction.reply({
            content: `Max credit ${fmt(CREDIT_MAX)}`,
            ephemeral: true,
          });
        const last = DB.lastCreditTake[uid] || 0;
        if (Date.now() - last < CREDIT_WEEKLY_MS)
          return interaction.reply({
            content: "You can take credit once per week",
            ephemeral: true,
          });
        if (DB.credit[uid] && DB.credit[uid] > 0)
          return interaction.reply({
            content: "Repay existing credit first",
            ephemeral: true,
          });
        const owed = Math.ceil(amount * CREDIT_MULT);
        DB.credit[uid] = amount;
        DB.creditOwed[uid] = owed;
        DB.creditDeadline[uid] = Date.now() + 7 * 24 * 3600 * 1000;
        DB.money[uid] = (DB.money[uid] || 0) + amount;
        DB.lastCreditTake[uid] = Date.now();
        saveDB();
        return interaction.reply({
          content: `Took ${fmt(amount)}. Owe ${fmt(owed)} in 7 days.`,
        });
      }

      if (cmd === "creditpay") {
        const pay = interaction.options.getInteger("amount");
        if (!pay || pay <= 0)
          return interaction.reply({
            content: "Invalid amount",
            ephemeral: true,
          });
        const owed = DB.creditOwed[uid] || 0;
        if (!owed)
          return interaction.reply({
            content: "You have no debt",
            ephemeral: true,
          });
        if (DB.money[uid] < pay)
          return interaction.reply({
            content: "Not enough money",
            ephemeral: true,
          });
        DB.money[uid] -= pay;
        DB.creditOwed[uid] = Math.max(0, owed - pay);
        if (DB.creditOwed[uid] === 0) {
          DB.credit[uid] = 0;
          DB.creditDeadline[uid] = 0;
        }
        saveDB();
        return interaction.reply({
          content: `Paid ${fmt(pay)}. Remaining ${fmt(DB.creditOwed[uid] || 0)}.`,
        });
      }

      if (cmd === "coinflip") {
        let side = (interaction.options.getString("side") || "").toLowerCase();
        if (side === "h") side = "heads";
        if (side === "t") side = "tails";
        if (!["heads", "tails"].includes(side))
          return interaction.reply({ content: "Use h/t", ephemeral: true });
        let amount = interaction.options.getInteger("amount");
        if (!amount || amount <= 0)
          return interaction.reply({
            content: "Invalid amount",
            ephemeral: true,
          });
        if (DB.money[uid] < amount)
          return interaction.reply({ content: "Not enough", ephemeral: true });
        if (amount > MAX_BET) amount = MAX_BET;

        const frames = [
          "🪙 Flipping...",
          "🪙 Flipping... •",
          "🪙 Flipping... ••",
          "🪙 Flipping... ✨",
        ];
        const msg = await interaction.reply({
          content: frames[0],
          fetchReply: true,
        });
        setTimeout(() => {
          try {
            msg.edit(frames[1]);
          } catch {}
        }, 300);
        setTimeout(() => {
          try {
            msg.edit(frames[2]);
          } catch {}
        }, 600);

        const base = 0.5;
        const luck = Math.min(getEffectiveLuck(uid, "coinflip"), 10000);
        let effective = base;
        if (luck > 1) {
          effective = base + (0.49 * (Math.log10(luck) / 4)); // log scaling up to 99%
        }
        if (effective > 0.99) effective = 0.99;

        setTimeout(() => {
          const flip =
            Math.random() < effective
              ? side
              : side === "heads"
                ? "tails"
                : "heads";
          if (flip === side) {
            const gain = Math.floor(amount * getCashBoost(uid));
            DB.money[uid] = (DB.money[uid] || 0) + gain;
            saveDB();
            return msg.edit(
              `🪙 Result: **${flip}** — 🎉 You won ${fmt(gain)} (cash x${getCashBoost(uid).toFixed(2)})`,
            );
          } else {
            DB.money[uid] = (DB.money[uid] || 0) - amount;
            saveDB();
            return msg.edit(
              `🪙 Result: **${flip}** — 💀 You lost ${fmt(amount)}`,
            );
          }
        }, 1200);
        return;
      }

      // /slot handled below
      if (cmd === "slot") {
        let bet = interaction.options.getInteger("amount");
        if (!bet || bet <= 0)
          return interaction.reply({ content: "Invalid bet", ephemeral: true });
        if (DB.money[uid] < bet)
          return interaction.reply({
            content: "Not enough money",
            ephemeral: true,
          });
        if (bet > MAX_BET) bet = MAX_BET;
        // take bet
        DB.money[uid] = (DB.money[uid] || 0) - bet;
        saveDB();

        const start = `🎰 | ⭕ | ⭕ | ⭕ |`;
        const msg = await interaction.reply({
          content: start,
          fetchReply: true,
        });
        setTimeout(() => {
          try {
            msg.edit(
              `🎰 | ${pickSymbol().emoji} | ${pickSymbol().emoji} | ${pickSymbol().emoji} |`,
            );
          } catch {}
        }, 400);
        setTimeout(() => {
          // decide win based on SLOT_WIN_CHANCE (42% requested)
          const luckMult = getEffectiveLuck(uid, "slot");
          const win = Math.random() < SLOT_WIN_CHANCE * luckMult;
          if (win) {
            // pick a winning symbol weighted
            const sym = pickSymbol();
            const same = sym.emoji;
            let multiplier = sym.mult || 1;
            // ultra symbol extremely rare: additional jackpot check
            if (sym.emoji === "🔱" && Math.random() < SLOT_JACKPOT_CHANCE) {
              multiplier = 10000;
            }
            const won = Math.max(
              0,
              Math.floor(bet * multiplier * getCashBoost(uid)),
            );
            DB.money[uid] = (DB.money[uid] || 0) + won;
            saveDB();
            try {
              msg.edit(
                `🎰 | ${same} | ${same} | ${same} |\n🎉 You won ${fmt(won)} (x${multiplier})`,
              );
            } catch {}
          } else {
            // lose: show non-matching symbols
            const s1 = pickSymbol().emoji;
            const s2 = pickSymbol().emoji;
            const s3 = pickSymbol().emoji;
            try {
              msg.edit(`🎰 | ${s1} | ${s2} | ${s3} |\n💀 You lost ${fmt(bet)}`);
            } catch {}
          }
        }, 1100);
        return;
      }

      if (cmd === "bundle") {
        const b1 = DB.bundles["1"],
          b2 = DB.bundles["2"],
          b3 = DB.bundles["3"],
          b4 = DB.bundles["4"];
        const row1 = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId("view:1")
            .setLabel(`1 — ${b1.name} (${fmt(b1.price)})`)
            .setStyle(ButtonStyle.Primary),
          new ButtonBuilder()
            .setCustomId("view:2")
            .setLabel(`2 — ${b2.name} (${fmt(b2.price)})`)
            .setStyle(ButtonStyle.Primary),
          new ButtonBuilder()
            .setCustomId("view:3")
            .setLabel(`3 — ${b3.name} (${fmt(b3.price)})`)
            .setStyle(ButtonStyle.Primary),
        );
        const row2 = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId("view:4")
            .setLabel(`4 — ${b4.name} (${fmt(b4.price)})`)
            .setStyle(ButtonStyle.Success),
        );
        return interaction.reply({
          content: "🛒 Bundle Shop — click a button to view",
          components: [row1, row2],
          ephemeral: false,
        });
      }

      if (cmd === "bank") {
        return interaction.reply({
          content: "🏦 **Sky Bank**\nYour bank balance: " + fmt(DB.bank[uid] || 0),
          ephemeral: true
        });
      }

      if (cmd === "status") {
        if (interaction.user.id !== OWNER_ID) return interaction.reply({ content: "❌ Owner only.", ephemeral: true });
        
        let status = "🟩 Everything works good";
        let issues = [];
        
        if (!process.env.DISCORD_TOKEN) issues.push("Token missing");
        if (!DB.money) issues.push("Database error");
        if (client.ws.ping > 500) issues.push("High latency");
        
        if (issues.length >= 4) status = "🟥 Critical issues detected";
        else if (issues.length >= 1) status = "🟨 Minor issues detected";
        
        return interaction.reply({
          embeds: [{
            title: "Bot Status",
            description: `${status}\n\n**Latency:** ${client.ws.ping}ms\n**Issues:** ${issues.length ? issues.join(", ") : "None"}`,
            color: issues.length === 0 ? 0x00ff00 : (issues.length < 3 ? 0xffff00 : 0xff0000)
          }],
          ephemeral: true
        });
      }

      if (cmd === "admin") {
        if (uid !== OWNER_ID)
          return interaction.reply({ content: "Owner only", ephemeral: true });
        const r1 = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId("adm_setmoney")
            .setLabel("Set Money")
            .setStyle(ButtonStyle.Primary),
          new ButtonBuilder()
            .setCustomId("adm_givemoney")
            .setLabel("Give Money")
            .setStyle(ButtonStyle.Success),
          new ButtonBuilder()
            .setCustomId("adm_reset")
            .setLabel("Reset User")
            .setStyle(ButtonStyle.Danger),
        );
        const r2 = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId("adm_view")
            .setLabel("View User")
            .setStyle(ButtonStyle.Secondary),
          new ButtonBuilder()
            .setCustomId("adm_luckmenu")
            .setLabel("Luck Panel")
            .setStyle(ButtonStyle.Primary),
          new ButtonBuilder()
            .setCustomId("adm_bundlegift")
            .setLabel("Bundle Gift")
            .setStyle(ButtonStyle.Success),
        );
        return interaction.reply({
          content:
            "Admin Panel — click an action then follow chat instructions",
          components: [r1, r2],
          ephemeral: true,
        });
      }
    } // end slash cmds

    // Buttons & selects
    if (interaction.isButton && interaction.isButton()) {
      const cid = interaction.customId;
      const uid = interaction.user.id;

      if (cid.startsWith("adm_luck_mode:")) {
        const mode = cid.split(":")[1];
        awaiting[uid] = { action: "adm_luck_mode", meta: { mode } };
        const getLuckBtnStyle = (val) => {
          const v = parseInt(val, 10);
          if (v < 100) return ButtonStyle.Secondary;
          if (v < 1000) return ButtonStyle.Primary;
          if (v < 100000) return ButtonStyle.Success;
          return ButtonStyle.Danger;
        };

        const row1 = new ActionRowBuilder().addComponents(
          ["2", "5", "10", "25", "50"].map(x => 
            new ButtonBuilder().setCustomId(`adm_luck_mult:${x}`).setLabel(`x${fmt(x)}`).setStyle(getLuckBtnStyle(x))
          )
        );
        const row2 = new ActionRowBuilder().addComponents(
          ["75", "100", "200", "300", "400"].map(x => 
            new ButtonBuilder().setCustomId(`adm_luck_mult:${x}`).setLabel(`x${fmt(x)}`).setStyle(getLuckBtnStyle(x))
          )
        );
        const row3 = new ActionRowBuilder().addComponents(
          ["500", "600", "675", "800", "1000"].map(x => 
            new ButtonBuilder().setCustomId(`adm_luck_mult:${x}`).setLabel(`x${fmt(x)}`).setStyle(getLuckBtnStyle(x))
          )
        );
        const row4 = new ActionRowBuilder().addComponents(
          ["5000", "10000", "50000", "80000", "100000"].map(x => 
            new ButtonBuilder().setCustomId(`adm_luck_mult:${x}`).setLabel(`x${fmt(x)}`).setStyle(getLuckBtnStyle(x))
          )
        );
        const row5 = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId("adm_luck_mult:1000000").setLabel(`x${fmt(1000000)}`).setStyle(ButtonStyle.Danger)
        );
        return interaction.update({
          content: `Mode: **${mode}**\nSelect the multiplier:`,
          components: [row1, row2, row3, row4, row5],
        });
      }

      if (cid.startsWith("adm_luck_mult:")) {
        const val = cid.split(":")[1];
        const mode = awaiting[uid]?.meta.mode || "all";
        
        if (val === "custom") {
          awaiting[uid] = { action: "adm_luck_custom", meta: { mode } };
          return interaction.update({
            content: `Mode: **${mode}**\nReply in chat with the custom luck amount:`,
            components: [],
          });
        }

        const mult = parseInt(val, 10);
        awaiting[uid] = {
          action: "adm_luck_assign",
          meta: { mode, mult },
        };
        return interaction.update({
          content: `Mode: **${mode}** | Multiplier: **x${mult}**\nReply with: \`<minutes (0 for permanent)> @user\` (or @everyone)`,
          components: [],
        });
      }

      // admin-only buttons
      if (cid.startsWith("adm_")) {
        if (uid !== OWNER_ID)
          return interaction.reply({ content: "Owner only", ephemeral: true });
        if (cid === "adm_setmoney") {
          awaiting[uid] = { action: "setmoney" };
          return interaction.reply({
            content: "Reply in chat: @user amount",
            ephemeral: true,
          });
        }
        if (cid === "adm_givemoney") {
          awaiting[uid] = { action: "givemoney", meta: { isSlash: true } };
          return interaction.reply({
            content: "Reply in chat: @user amount",
            ephemeral: true,
          });
        }
        if (cid === "adm_reset") {
          awaiting[uid] = { action: "reset" };
          return interaction.reply({
            content: "Reply in chat: @user",
            ephemeral: true,
          });
        }
        if (cid === "adm_view") {
          awaiting[uid] = { action: "view" };
          return interaction.reply({
            content: "Reply in chat: @user",
            ephemeral: true,
          });
        }
        if (cid === "adm_luckmenu") {
          const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId("adm_luck_mode:all").setLabel("All Games").setStyle(ButtonStyle.Primary),
            new ButtonBuilder().setCustomId("adm_luck_mode:coinflip").setLabel("Coinflip").setStyle(ButtonStyle.Secondary),
            new ButtonBuilder().setCustomId("adm_luck_mode:slot").setLabel("Slot").setStyle(ButtonStyle.Secondary),
            new ButtonBuilder().setCustomId("adm_luck_mode:rise").setLabel("Rise").setStyle(ButtonStyle.Secondary),
          );
          return interaction.reply({
            ephemeral: true,
            content: "Select the game mode for the boost:",
            components: [row],
          });
        }
        if (cid === "adm_bundlegift") {
          const row1 = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
              .setCustomId("gift_normal")
              .setLabel("Normal Bundle Gift")
              .setStyle(ButtonStyle.Primary),
            new ButtonBuilder()
              .setCustomId("gift_admin")
              .setLabel("Admin Bundle Gift")
              .setStyle(ButtonStyle.Success),
          );
          const row2 = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
              .setCustomId("gift_bank")
              .setLabel("Bank Bundle Gift")
              .setStyle(ButtonStyle.Primary),
            new ButtonBuilder()
              .setCustomId("gift_adminbank")
              .setLabel("Admin Bank Bundle Gift")
              .setStyle(ButtonStyle.Secondary),
          );
          const row3 = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
              .setCustomId("gift_abuse")
              .setLabel("Admin Abuse Bundle Gift")
              .setStyle(ButtonStyle.Danger),
          );
          return interaction.reply({
            content: "Bundle Gift Menu",
            components: [row1, row2, row3],
            ephemeral: true,
          });
        }
      }

      // bundle view & buy
      if (cid.startsWith("view:")) {
        const bid = cid.split(":")[1];
        const b = DB.bundles[bid];
        if (!b)
          return interaction.reply({
            content: "Bundle not found",
            ephemeral: true,
          });
        const buyRow = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId(`buy:${bid}:${interaction.user.id}`)
            .setLabel("Buy")
            .setStyle(ButtonStyle.Success),
          new ButtonBuilder()
            .setCustomId(`cancel:${bid}:${interaction.user.id}`)
            .setLabel("Cancel")
            .setStyle(ButtonStyle.Secondary),
        );
        return interaction.reply({
          content: `${b.name} — ${fmt(b.price)} NEXOS\nLuck x${b.luck} Cash x${b.cash}`,
          components: [buyRow],
          ephemeral: true,
        });
      }

      if (cid.startsWith("buy:")) {
        const parts = cid.split(":");
        const bid = parts[1],
          buyer = parts[2];
        if (interaction.user.id !== buyer)
          return interaction.reply({
            content: "This purchase is not for you",
            ephemeral: true,
          });
        const b = DB.bundles[bid];
        if (!b)
          return interaction.update({
            content: "Bundle removed",
            components: [],
            ephemeral: true,
          });
        if ((DB.money[buyer] || 0) < b.price)
          return interaction.update({
            content: "Not enough money",
            components: [],
            ephemeral: true,
          });
        if (DB.creditOwed[buyer] && DB.creditOwed[buyer] > 0)
          return interaction.update({
            content: "You have unpaid credit. Cannot buy bundles.",
            components: [],
            ephemeral: true,
          });
        DB.money[buyer] -= b.price;
        DB.userBoosts[buyer] = DB.userBoosts[buyer] || { luck: 1, cash: 1 };
        DB.userBoosts[buyer].luck = Math.max(DB.userBoosts[buyer].luck, b.luck);
        DB.userBoosts[buyer].cash = Math.max(DB.userBoosts[buyer].cash, b.cash);
        // buying normal bundle clears adminAbuse temp if present
        if (DB.userBoosts[buyer].adminAbuse)
          delete DB.userBoosts[buyer].adminAbuse;
        saveDB();
        await interaction.update({
          content: `✅ You purchased ${b.name}`,
          components: [],
          ephemeral: true,
        });
        try {
          await interaction.followUp({
            content: `<@${buyer}> bought ${b.name}`,
          });
        } catch (e) {}
        return;
      }

      if (cid.startsWith("cancel:"))
        return interaction.update({
          content: "Cancelled",
          components: [],
          ephemeral: true,
        });

      // bank buttons
      if (cid === "bank_deposit") {
        DB.bank[uid] = (DB.bank[uid] || 0) + (DB.money[uid] || 0);
        DB.money[uid] = 0;
        saveDB();
        return interaction.reply({
          content: "Deposited all to bank",
          ephemeral: true,
        });
      }
      if (cid === "bank_withdraw") {
        DB.money[uid] = (DB.money[uid] || 0) + (DB.bank[uid] || 0);
        DB.bank[uid] = 0;
        saveDB();
        return interaction.reply({
          content: "Withdrew all from bank",
          ephemeral: true,
        });
      }
      if (cid === "bank_balance") {
        return interaction.reply({
          content: "Bank balance: " + fmt(DB.bank[uid] || 0),
          ephemeral: true,
        });
      }
    }
  } catch (e) {
    console.error("interactionCreate error", e);
    if (interaction.replied || interaction.deferred) {
      interaction.followUp({ content: "Something went wrong.", ephemeral: true }).catch(() => {});
    } else {
      interaction.reply({ content: "Something went wrong.", ephemeral: true }).catch(() => {});
    }
  }
});
console.log("DOSYA BURAYA KADAR OKUNDU");
client.login(TOKEN);































































































