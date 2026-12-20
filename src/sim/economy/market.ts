// The dark web (docs/design/economy.md): what the war brings back, sold
// quietly. Vampire tissue to pharmaceutical labs, the bloodlines' hoarded
// history to private collectors, what our workshops make, our spare kit and
// our research. Every good has a demand meter: each sale pays the price
// times demand and knocks demand down; it recovers by itself day by day. A
// player who sells a little of everything, steadily, earns far more than one
// who floods one market. Buying is a cart: equipment shipped to a base in 40
// hours, information at once, and a crypto tumbler's 20% on top.
import { countRooms } from "../base/building";
import { itemSpace, storageBlocker } from "../base/storage";
import { BLOODLINES } from "../../data/bloodlines";
import { difficulty } from "../../data/difficulty";
import { regionById } from "../../data/regions";
import { changeSupport, creditRegion, PLEDGE } from "./economy";
import { rng } from "../core/rng";
import { changeSecrecy } from "../campaign/secrecy";
import { ITEM_IDS, ITEMS, PERFECTI_SAMPLE, sampleOf, type ItemId } from "../../data/equipment";
import { AMMO, CALIBRES, isAmmo } from "../../data/ammo";
import { AIRCRAFT, type AircraftKind } from "../../data/aircraft";
import { freeBays } from "../people/personnel";
import { PROJECTS, projectById, RESEARCH_EFFECTS } from "../../data/research";
import { addStock, stockAt } from "../people/equipment";
import { learnTopic, prereqsMet, researched } from "../base/research";
import { itemCount } from "../base/transfers";
import { DAY, HOUR } from "../core/time";
import {
  addLog,
  isReady,
  type Artifact,
  type GameState,
  type GoodId,
  type MarketKey,
  type SiteKind,
  craftById,
  housesFallen,
  isCraftDeployed,
  readyBase,
  installationById,
} from "../core/state";

interface GoodDef {
  id: GoodId;
  name: string;
  /** One unit, for "sold 2 ___". */
  unit: string;
  buyer: string;
  /** Full price at full demand (before difficulty). */
  price: number;
  /** Demand lost per unit sold. */
  drop: number;
  /** Secrecy each sale costs: anything that came out of a vampire leaves a trail. */
  secrecy: number;
  /** Research needed before anyone will buy it (products: before we can make it). */
  requires?: string;
  /** It moves the hunt forward (tissue, blood, captives): it can be sold, never bought. Whatever advances the story has to be taken. */
  story?: boolean;
}

/** Demand regained per day (all markets). At 1%/day a market with drop 0.15 takes two units a month at full price. */
export const DEMAND_RECOVERY = 0.01;
/** Demand never falls below this: there is always someone, at a price. */
const DEMAND_FLOOR = 0.1;

export const GOODS: Record<GoodId, GoodDef> = {
  tissue: {
    id: "tissue",
    name: "Vampire tissue",
    unit: "sample",
    buyer: "a pharmaceutical lab that asks no questions",
    price: 500_000,
    drop: 0.15,
    secrecy: 5, // by difficulty: goodSecrecy
    story: true,
  },
};
export const GOOD_IDS = Object.keys(GOODS) as GoodId[];
export const isGoodId = (x: unknown): x is GoodId => typeof x === "string" && x in GOODS;

/** What the labs know decides what tissue is worth: raw curiosity, then a body we understand, then blood we can use. */
const TISSUE_PRICES: [string | null, number][] = [
  ["haematology", 1_000_000],
  ["vampire-physiology", 750_000],
  [null, 500_000],
];

/** Collectors: one market for every artifact. */
const ARTIFACT_DROP = 0.2;
export const ARTIFACT_SECRECY = 0.5;
/** Returning an artifact to where it was taken from: support there. */
export const RETURN_SUPPORT = 0.5;

/** Chance a won strike recovers an artifact, and what it's worth. A lair always gives up its treasure. */
const ARTIFACT_FINDS: Record<SiteKind, { chance: number; value: [number, number] } | null> = {
  nest: null,
  den: { chance: 0.3, value: [120_000, 250_000] },
  haven: { chance: 0.6, value: [250_000, 500_000] },
  lair: { chance: 1, value: [250_000, 500_000] },
};
const TREASURE_VALUE: [number, number] = [1_000_000, 1_600_000];

/** Eight hundred years of keeping things. The first of each list is the line's treasure, found in its lair. */
const ARTIFACTS: Record<string, string[]> = {
  ashgrove: [
    "The Ashgrove charter: a land grant signed in 1664, with a second, older signature in brown ink",
    "A Dutch trading company ledger from New Amsterdam, bound in calfskin",
    "A page of the Salem examinations, 1692, with one accuser's name cut out",
    "A Spanish mission bell from Alta California",
    "A Gilded Age jeweller's case of mourning brooches, each with a lock of hair",
    "Letters from a Confederate field surgeon, never posted",
  ],
  huaca: [
    "The Sun mask of the Huaca: hammered gold, older than the Inca",
    "A Moche gold ear spool",
    "A Chimú featherwork tabard",
    "A silver monstrance from the mint at Potosí",
    "An Inca quipu, its knots intact",
    "A carved retablo from a Jesuit mission",
  ],
  carcassonne: [
    "The Book of the Perfect: a Cathar ritual in Occitan, annotated in Agnes's hand",
    "A Templar seal matrix",
    "A reliquary missing from Saint-Sernin since 1572",
    "A troubadour's songbook with its music",
    "A purse of gold florins from a Florentine bank",
    "A copy of an inquisitor's register from Pamiers, 1320, with names struck out",
  ],
  sahel: [
    "The Brood's astrolabe: brass and silver, from Toledo by way of Timbuktu",
    "A folio from a Timbuktu library",
    "An Ethiopian processional cross",
    "A Fatimid rock-crystal ewer",
    "A Mamluk Qur'an box, inlaid with silver",
    "A set of Akan gold weights",
  ],
  jade: [
    "The Jade Court's seal: an imperial seal of the Ming, carved from one stone",
    "A Tang funerary horse in three-colour glaze",
    "A Song celadon bowl",
    "A Heian-period lacquer writing box",
    "A Goryeo celadon vase",
    "A Mughal jade wine cup",
  ],
  nullarbor: [
    "The Nullarbor chart: a Dutch map of the southern coast, older than any record of it",
    "Carved pearl shell from Broome",
    "Silver coins from a Dutch wreck off the Abrolhos",
    "A gold kris from Majapahit",
    "A tin of gold nuggets from the first rushes",
    "A galleon's astrolabe from Manila",
  ],
};

// ---------------------------------------------------------------------------

const priceScale = (s: GameState) => difficulty(s.difficulty).marketPrices;

export const demandOf = (s: GameState, k: MarketKey) => s.market.demand[k] ?? 1;

/** Full price of a good now (before demand). Only one good is ours to sell: their tissue. */
const basePrice = (s: GameState, _id: GoodId): number =>
  TISSUE_PRICES.find(([r]) => r === null || s.research.done.includes(r))![1];

/** Secrecy a sale costs: a sample is proof, so it is heavy, and set by difficulty (less once
 *  Genetic obfuscation hides what it is). */
export const goodSecrecy = (s: GameState, _id: GoodId) =>
  difficulty(s.difficulty).tissueSecrecy *
  (s.research.done.includes("genetic-obfuscation") ? RESEARCH_EFFECTS.obfuscatedSale : 1);

const round = (n: number) => Math.round(n / 1_000) * 1_000;

/** What a unit fetches at full demand, on this difficulty. */
export const fullPrice = (s: GameState, id: GoodId) => round(basePrice(s, id) * priceScale(s));
/** What the next unit fetches. */
export const offerFor = (s: GameState, id: GoodId) =>
  round(basePrice(s, id) * demandOf(s, id) * priceScale(s));
export const artifactOffer = (s: GameState, a: Artifact) =>
  round(a.value * demandOf(s, "artifacts") * priceScale(s));

/** Tissue for sale: the vampires' and ferals' samples in our stores. An elder's blood, and the
 *  Perfecti Sample, are the hunt's and never go with them. */
const saleSamples = (s: GameState) =>
  s.installations
    .filter((b) => isReady(s, b))
    .flatMap((b) =>
      (Object.entries(b.armoury ?? {}) as [ItemId, number][])
        .filter(
          ([x, n]) =>
            n > 0 && x !== PERFECTI_SAMPLE && sampleOf(x)?.kind !== "elder" && !!sampleOf(x),
        )
        .map(([x, n]) => ({ b, x, n })),
    );

/** Units on hand. Tissue is the samples in our stores. */
export function stockOf(s: GameState, _id: GoodId): number {
  return saleSamples(s).reduce((t, x) => t + x.n, 0);
}

/** Act I: the samples are hers, and selling one would lead her to Padova. */
export const TISSUE_HELD =
  "Not while she hunts us: the tissue is the Perfecti's, and a sale would lead her to our door.";

export function sellBlocker(s: GameState, id: GoodId): string | null {
  if (stockOf(s, id) <= 0)
    return id === "tissue" ? "No tissue samples in our stores." : "Nothing in stock.";
  if (s.story.exposed) return "Nobody will deal with the Order now.";
  if (id === "tissue" && s.story.act === 1) return TISSUE_HELD;
  return null;
}

/** Sells one unit. */
export function sellGood(s: GameState, id: GoodId): string | null {
  const why = sellBlocker(s, id);
  if (why) return why;
  const g = GOODS[id];
  const paid = offerFor(s, id);
  // From the biggest pile, so the laboratories keep one of each.
  const { b, x } = saleSamples(s).sort((a, c) => c.n - a.n)[0]!;
  addStock(b, x, -1);
  s.market.demand[id] = Math.max(DEMAND_FLOOR, demandOf(s, id) - g.drop);
  s.funds += paid;
  s.market.earned += paid;
  addLog(
    s,
    `Sold a ${g.unit} of ${g.name.toLowerCase()} for $${paid.toLocaleString("en-US")}.`,
    "good",
  );
  const cost = goodSecrecy(s, id);
  if (cost) changeSecrecy(s, -cost, `${g.name.toLowerCase()} on the market`);
  return null;
}

export function sellArtifact(s: GameState, artifactId: string): string | null {
  const a = s.market.artifacts.find((x) => x.id === artifactId);
  if (!a) return "No such piece.";
  if (s.story.exposed) return "Nobody will deal with the Order now.";
  const paid = artifactOffer(s, a);
  s.market.artifacts = s.market.artifacts.filter((x) => x !== a);
  s.market.demand.artifacts = Math.max(DEMAND_FLOOR, demandOf(s, "artifacts") - ARTIFACT_DROP);
  s.funds += paid;
  s.market.earned += paid;
  addLog(
    s,
    `Sold to a private collector for $${paid.toLocaleString("en-US")}: ${shortName(a)}.`,
    "good",
  );
  changeSecrecy(s, -ARTIFACT_SECRECY, "a stolen piece surfaces at auction");
  return null;
}

/** Hands a piece back to the church or museum it came from: support where it was taken, and goodwill. */
export function returnArtifact(s: GameState, artifactId: string): string | null {
  const a = s.market.artifacts.find((x) => x.id === artifactId);
  if (!a) return "No such piece.";
  s.market.artifacts = s.market.artifacts.filter((x) => x !== a);
  changeSupport(s, a.regionId, RETURN_SUPPORT);
  creditRegion(s, a.regionId, PLEDGE.returned);
  addLog(s, `Returned, quietly, in ${regionById(a.regionId)?.name}: ${shortName(a)}.`, "good");
  return null;
}

export const shortName = (a: Artifact) => a.name.split(":")[0]!;

/** A won strike may turn up something old. Returns it (already in the vault) or null. */
export function findArtifact(
  s: GameState,
  bloodline: string,
  kind: SiteKind,
  regionId: string,
  city: string,
): Artifact[] {
  const find = ARTIFACT_FINDS[kind];
  if (!find) return [];
  const r = rng(s);
  const names = ARTIFACTS[bloodline] ?? ARTIFACTS[BLOODLINES[0]!.id]!;
  const held = new Set([...s.market.artifacts.map((x) => x.name), ...s.market.found]);
  const out: Artifact[] = [];
  const add = (name: string, value: number, treasure: boolean) => {
    const a: Artifact = {
      id: `art-${s.nextId++}`,
      name,
      bloodline,
      regionId,
      city,
      value: round(value),
      takenAt: s.time,
      treasure,
    };
    s.market.artifacts.push(a);
    s.market.found.push(name);
    out.push(a);
  };
  if (kind === "lair") add(names[0]!, r.real(...TREASURE_VALUE), true);
  const left = names.slice(1).filter((n) => !held.has(n));
  if (left.length && r.chance(find.chance)) add(r.pick(left), r.real(...find.value), false);
  return out;
}

// ---------------------------------------------------------------------------
// Research (user, 2026-11-23): public science is bought as information; what
// only we know can be sold once, and goes public some weeks later. Then
// others make its products too, and anything that needs it turns up for sale.
// ---------------------------------------------------------------------------

/** What a point of research is worth, bought or sold (before difficulty). */
export const RESEARCH_PRICE_PER_POINT = 1_500;
/** Days from selling research to its being out in the world. */
export const LEAK_DAYS: [number, number] = [30, 60];
/** Royalties (docs/design/economy.md, "Released research"): a licensee that has our released
 *  portion ships product and pays every month — this share of the list price while the science is
 *  still ours alone, less once it is public and others make it too, for this many months from the
 *  release. The Order earns from its science by letting it out, not by running a factory. */
export const ROYALTY_SHARE = 0.15;
export const ROYALTY_PUBLIC = 0.05;
export const ROYALTY_MONTHS = 12;
const ROYALTY_DAYS = ROYALTY_MONTHS * 30;

/** What a released topic pays this month; 0 once the licence has run its course. */
export function royaltyOf(s: GameState, id: string): number {
  const sold = s.market.sold?.[id];
  if (!sold || s.time >= sold.soldAt + ROYALTY_DAYS * DAY) return 0;
  return round(researchPrice(s, id) * (sold.publicAt <= s.time ? ROYALTY_PUBLIC : ROYALTY_SHARE));
}

/** Every licence that still pays, biggest first. */
export const royalties = (s: GameState) =>
  Object.keys(s.market.sold ?? {})
    .map((id) => ({ id, paid: royaltyOf(s, id) }))
    .filter((r) => r.paid > 0)
    .sort((a, b) => b.paid - a.paid);

/** What every live licence pays in a month. */
export const royaltiesDue = (s: GameState) => royalties(s).reduce((t, r) => t + r.paid, 0);

/** Month end: the licensees pay. */
export function payRoyalties(s: GameState): number {
  const due = royalties(s);
  const total = royaltiesDue(s);
  if (!total) return 0;
  s.funds += total;
  addLog(
    s,
    `Royalties on our released research: $${total.toLocaleString("en-US")} from ${due.length} licence${due.length === 1 ? "" : "s"}.`,
    "good",
  );
  return total;
}

/** Research for sale or sold: list price, either way. */
export const researchPrice = (s: GameState, id: string) =>
  round((projectById(id)?.points ?? 0) * RESEARCH_PRICE_PER_POINT * priceScale(s));

/** Out in the world: science everyone has, or ours once it has leaked. */
export function topicPublic(s: GameState, id: string): boolean {
  if (projectById(id)?.trade && "public" in projectById(id)!.trade!) return true;
  const sold = s.market.sold?.[id];
  return !!sold && sold.publicAt <= s.time;
}

/** Public topics we don't know yet and could follow (their prerequisites are done). */
export const infoForSale = (s: GameState) =>
  PROJECTS.filter(
    (p) => p.trade && "public" in p.trade && !researched(s, p.id) && prereqsMet(s, p),
  );

/** Research of ours that someone would pay for: done, ours alone, and with a portion that can be
 *  released (data/research.ts, `release`). What is sold is that portion, never the file. */
export const researchToSell = (s: GameState) =>
  PROJECTS.filter((p) => p.trade && "buyer" in p.trade && p.release && researched(s, p.id));

export function sellResearchBlocker(s: GameState, id: string): string | null {
  const p = projectById(id);
  if (!p?.trade || "public" in p.trade) return "Common knowledge: nobody pays for it.";
  if (!p.release) return "No part of it can be released: it is all vampire specifics.";
  if (!researched(s, id)) return "We don't know it yet.";
  if (s.market.sold?.[id]) return "Sold already. Nobody pays twice for the same data.";
  if (s.story.exposed) return "Nobody will deal with the Order now.";
  return null;
}

/** Sells a topic's releasable portion, the paragraph marked (R). The file stays ours, and so does
 *  what the portion leaves out; in a month or two the portion is public. */
export function sellResearch(s: GameState, id: string): string | null {
  const why = sellResearchBlocker(s, id);
  if (why) return why;
  const p = projectById(id)!;
  const trade = p.trade as { buyer: string; secrecy: number };
  const paid = researchPrice(s, id);
  (s.market.sold ??= {})[id] = {
    soldAt: s.time,
    publicAt: s.time + Math.round(rng(s).real(...LEAK_DAYS)) * DAY,
  };
  s.funds += paid;
  s.market.earned += paid;
  addLog(
    s,
    `Released the unclassified portion of our ${p.name.toLowerCase()} work to ${trade.buyer.split(",")[0]} for $${paid.toLocaleString("en-US")}.`,
    "good",
  );
  if (trade.secrecy) changeSecrecy(s, -trade.secrecy, "our research sold on");
  return null;
}

/** Goods and items that need a topic, for the news that it's out. */
const madeFrom = (id: string) => [
  ...GOOD_IDS.filter((g) => GOODS[g].requires === id).map((g) => GOODS[g].name.toLowerCase()),
  ...ITEM_IDS.filter((x) => ITEMS[x].requires === id).map((x) => ITEMS[x].name.toLowerCase()),
];

// ---------------------------------------------------------------------------
// The cart (user, 2026-11-23): items and information at one price whichever
// way they go, a 20% tumbler fee on every order so buying and selling back
// never pays, and every parcel 40 hours on the way.
// ---------------------------------------------------------------------------

/** Laundering the payment through a crypto tumbler: this share on top of every order. */
export const TUMBLER_FEE = 0.2;
/** Every parcel, wherever it goes. */
export const SHIPPING_HOURS = 40;

export interface Order {
  /** Equipment, shipped to `baseId`. */
  items: Partial<Record<ItemId, number>>;
  /** Aircraft, flown in to `baseId`'s free hangars. */
  aircraft?: Partial<Record<AircraftKind, number>>;
  /** Research topics (public science), known at once. */
  info: string[];
  baseId?: string;
}

/** Equipment the dark web sells: anything that needs no research, or research that is out in the world.
 *  Never what only we could have made. */
export function itemOnSale(s: GameState, item: ItemId): boolean {
  const d = ITEMS[item];
  if (!d.cost || housesFallen(s) < (d.afterFall ?? 0)) return false;
  if (d.commercial && d.requires && researched(s, d.requires)) return true;
  return !d.requires || topicPublic(s, d.requires);
}

/** What the market sells at a time: a batch of rounds (a box of small-arms rounds: data/ammo.ts), else one. */
export const lotOf = (item: ItemId) => (isAmmo(item) ? CALIBRES[AMMO[item].calibre].batch : 1);
/** Equipment at list price, whichever way it goes: a lot of rounds, else one. */
export const itemPrice = (item: ItemId) => Math.round(ITEMS[item].cost * lotOf(item));

const aircraftLines = (o: Order) =>
  (Object.entries(o.aircraft ?? {}) as [AircraftKind, number][]).filter(([, n]) => n > 0);
/** How many aircraft an order flies in. */
export const aircraftCount = (o: Order) => aircraftLines(o).reduce((t, [, n]) => t + n, 0);

export function orderTotal(
  s: GameState,
  o: Order,
): { subtotal: number; fee: number; total: number } {
  const subtotal =
    (Object.entries(o.items) as [ItemId, number][]).reduce(
      (t, [x, n]) => t + itemPrice(x) * (n ?? 0),
      0,
    ) +
    aircraftLines(o).reduce((t, [k, n]) => t + AIRCRAFT[k].price * n, 0) +
    o.info.reduce((t, id) => t + researchPrice(s, id), 0);
  const fee = Math.round(subtotal * TUMBLER_FEE);
  return { subtotal, fee, total: subtotal + fee };
}

const parcelCount = (o: Order) => itemCount(o.items);

export function orderBlocker(s: GameState, o: Order): string | null {
  if (s.story.exposed) return "Nobody will deal with the Order now.";
  const lines = Object.entries(o.items) as [ItemId, number][];
  if (!lines.some(([, n]) => n > 0) && !o.info.length && !aircraftCount(o))
    return "The cart is empty.";
  for (const [k, n] of Object.entries(o.aircraft ?? {}))
    if (!(k in AIRCRAFT) || !Number.isInteger(n) || (n ?? 0) < 0)
      return "Something in the cart isn't right.";
  for (const [x, n] of lines) {
    if (!(x in ITEMS) || !Number.isInteger(n) || n < 0) return "Something in the cart isn't right.";
    if (n > 0 && !itemOnSale(s, x)) return `Nobody sells ${ITEMS[x].name.toLowerCase()}s.`;
  }
  if (new Set(o.info).size !== o.info.length) return "The same data twice.";
  const offered = new Set(infoForSale(s).map((p) => p.id));
  for (const id of o.info)
    if (!offered.has(id)) return `Nobody sells ${projectById(id)?.name.toLowerCase() ?? "that"}.`;
  if (parcelCount(o) > 0) {
    const to = s.installations.find((b) => b.id === o.baseId && b.kind === "base" && isReady(s, b));
    if (!to) return "Choose where it ships.";
    if (!countRooms(to, "storage")) return `${to.name} has no storage to take it.`;
    const space = (Object.entries(o.items) as [ItemId, number][]).reduce(
      (t, [x, n]) => t + itemSpace(x, (n ?? 0) * lotOf(x)),
      0,
    );
    const full = storageBlocker(s, to, space);
    if (full) return full;
  }
  if (aircraftCount(o) > 0) {
    const to = s.installations.find((b) => b.id === o.baseId && b.kind === "base" && isReady(s, b));
    if (!to) return "Choose where it flies in.";
    const free = freeBays(s, to.id);
    if (aircraftCount(o) > free)
      return free
        ? `${to.name} has room for ${free} more aircraft.`
        : `${to.name} has no free hangar.`;
  }
  if (s.funds < orderTotal(s, o).total) return "Not enough funds.";
  return null;
}

/** Pays for a cart: information now, equipment in a parcel to the base. */
export function placeOrder(s: GameState, o: Order): string | null {
  const why = orderBlocker(s, o);
  if (why) return why;
  s.funds -= orderTotal(s, o).total;
  for (const id of o.info) learnTopic(s, id);
  if (o.info.length)
    addLog(
      s,
      `Bought on the dark web: ${o.info.map((id) => projectById(id)!.name).join(", ")}. Our people know it now.`,
      "good",
    );
  const items: Partial<Record<ItemId, number>> = {};
  // A cart counts lots (boxes of rounds); the shipment carries the rounds.
  for (const [x, n] of Object.entries(o.items) as [ItemId, number][])
    if (n > 0) items[x] = n * lotOf(x);
  const aircraft = Object.fromEntries(aircraftLines(o)) as Order["aircraft"];
  if (aircraftCount(o)) {
    const to = installationById(s, o.baseId)!;
    (s.shipments ??= []).push({
      id: `ship-${s.nextId++}`,
      toBaseId: to.id,
      arriveAt: s.time + SHIPPING_HOURS * HOUR,
      items: {},
      aircraft,
      darkWeb: true,
    });
    addLog(
      s,
      `Bought on the dark web: ${aircraftLines(o)
        .map(([k, n]) => `${n} ${AIRCRAFT[k].name.toLowerCase()}${n === 1 ? "" : "s"}`)
        .join(", ")} for ${to.name}, flown in within ${SHIPPING_HOURS} hours.`,
    );
  }
  if (itemCount(items)) {
    const to = installationById(s, o.baseId)!;
    (s.shipments ??= []).push({
      id: `ship-${s.nextId++}`,
      toBaseId: to.id,
      arriveAt: s.time + SHIPPING_HOURS * HOUR,
      items,
      darkWeb: true,
    });
    addLog(
      s,
      `Ordered on the dark web: ${itemCount(items)} item${itemCount(items) === 1 ? "" : "s"} for ${to.name}, ${SHIPPING_HOURS} hours away.`,
    );
  }
  return null;
}

/** Items bought and still on the way to a base. */
export const onOrder = (s: GameState, baseId: string, item: ItemId) =>
  (s.shipments ?? [])
    .filter((x) => x.darkWeb && x.toBaseId === baseId)
    .reduce((t, x) => t + (x.items[item] ?? 0), 0);

export function sellItemBlocker(s: GameState, baseId: string, item: ItemId): string | null {
  const b = s.installations.find((x) => x.id === baseId && isReady(s, x));
  if (!b) return "No operational base there.";
  if (!ITEMS[item].cost) return "Nobody pays for that.";
  if (stockAt(b, item) <= 0) return "None in the armoury.";
  if (s.story.exposed) return "Nobody will deal with the Order now.";
  return null;
}

// ---------------------------------------------------------------------------
// Arms dealing (user, 2026-11-29): anything we can carry sells, to buyers who
// don't say who they are. Each item, and each kind of aircraft, is a market of
// its own: list price at full demand, demand down with each sale by the
// share of the market it took. Selling a little of many things pays best.
// ---------------------------------------------------------------------------

/** What a market for one item takes, at list price, before its demand halves. */
export const ITEM_MARKET_DEPTH = 120_000;
/** Demand lost by an aircraft sale (one a month at full price, about). */
export const AIRCRAFT_DROP = 0.35;

export const itemMarket = (item: ItemId): MarketKey => `item:${item}`;
export const aircraftMarket = (kind: AircraftKind): MarketKey => `aircraft:${kind}`;

/** What the next lot of an item (rounds: a batch) fetches. */
export const itemOffer = (s: GameState, item: ItemId) =>
  Math.round(itemPrice(item) * demandOf(s, itemMarket(item)) * priceScale(s));

/** Sells lots out of a base's armoury (not what agents carry), each at what the market pays then. */
export function sellItem(s: GameState, baseId: string, item: ItemId, n = 1): string | null {
  const b = installationById(s, baseId)!;
  let paid = 0;
  let sold = 0;
  for (let i = 0; i < n; i++) {
    const why = sellItemBlocker(s, baseId, item);
    if (why) {
      if (!i) return why;
      break;
    }
    // What's left of a lot sells at the price a round.
    const k = Math.min(lotOf(item), stockAt(b, item));
    const price = Math.round((itemOffer(s, item) * k) / lotOf(item));
    addStock(b, item, -k);
    paid += price;
    sold++;
    const key = itemMarket(item);
    s.market.demand[key] = Math.max(
      DEMAND_FLOOR,
      demandOf(s, key) - (ITEMS[item].cost * k) / ITEM_MARKET_DEPTH,
    );
  }
  s.funds += paid;
  s.market.earned += paid;
  const lots = isAmmo(item) && lotOf(item) > 1 ? `lot${sold === 1 ? "" : "s"} of ` : "";
  addLog(
    s,
    `Sold ${sold === 1 ? "a" : sold} ${lots}${ITEMS[item].name.toLowerCase()}${!lots && sold !== 1 ? "s" : ""} from ${b.name} for $${paid.toLocaleString("en-US")}.`,
    "good",
  );
  return null;
}

/** What an aircraft of ours fetches now (fuel tanks and a surgical module add to it). */
export function aircraftOffer(
  s: GameState,
  a: { kind: AircraftKind; tanks?: boolean; surgery?: boolean },
): number {
  const d = AIRCRAFT[a.kind];
  return round(
    (d.price + (a.tanks ? d.tankPrice : 0) + (a.surgery ? d.surgeryPrice : 0)) *
      demandOf(s, aircraftMarket(a.kind)) *
      priceScale(s),
  );
}

export function sellAircraftBlocker(s: GameState, aircraftId: string): string | null {
  const a = craftById(s, aircraftId);
  if (!a) return "No such aircraft.";
  // Waiting at the airfield by one of our bases (no hangar for it): sold from there, once empty.
  const waiting = a.at?.kind === "field" && !!a.at.by && !!readyBase(s, a.at.by);
  if (isCraftDeployed(s, a) && !waiting) return `${a.name} is away.`;
  if (waiting && (a.aboard.length || a.cargo)) return `Set down those aboard ${a.name} first.`;
  // Its kit stays aboard between missions (unloadCargo): sold with it, it would be lost.
  if (a.cargo) return `Empty ${a.name}'s hold first.`;
  if (s.story.exposed) return "Nobody will deal with the Order now.";
  return null;
}

/** Sells an aircraft on the dark web. */
export function sellAircraft(s: GameState, aircraftId: string): string | null {
  const why = sellAircraftBlocker(s, aircraftId);
  if (why) return why;
  const a = craftById(s, aircraftId)!;
  const paid = aircraftOffer(s, a);
  s.aircraft = s.aircraft.filter((x) => x.id !== aircraftId);
  const key = aircraftMarket(a.kind);
  s.market.demand[key] = Math.max(DEMAND_FLOOR, demandOf(s, key) - AIRCRAFT_DROP);
  s.funds += paid;
  s.market.earned += paid;
  addLog(s, `${a.name} sold for $${paid.toLocaleString("en-US")}.`, "good");
  return null;
}

/** Daily: demand recovers; research we sold comes out. */
export function dailyMarket(s: GameState) {
  for (const k of Object.keys(s.market.demand) as MarketKey[])
    s.market.demand[k] = Math.min(1, (s.market.demand[k] ?? 1) + DEMAND_RECOVERY);
  for (const [id, x] of Object.entries(s.market.sold ?? {})) {
    if (x.out || x.publicAt > s.time) continue;
    x.out = true;
    const made = madeFrom(id);
    addLog(
      s,
      `Our ${projectById(id)?.name.toLowerCase() ?? id} data is out in the world.${made.length ? ` Others make ${made.join(" and ")} now, and the dark web sells it.` : ""}`,
      "bad",
    );
  }
}

export const newMarket = (): GameState["market"] => ({
  stock: {},
  demand: {},
  artifacts: [],
  found: [],
  earned: 0,
});
