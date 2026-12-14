// Starting a new campaign: Base Padova, an Operational Base with its own SIGINT centre.
import { newBloodlineStates } from "./bloodlines";
import { newNetworks } from "../intel/networks";
import { difficulty, type DifficultyId } from "../../data/difficulty";
import { PADOVA } from "../../data/places";
import { REGIONS } from "../../data/regions";
import { foundOrder } from "../people/personnel";
import { addLog, STATE_VERSION, type GameState, type Installation } from "../core/state";
import { newStory, openingBriefing } from "./story";
import { newMarket } from "../economy/market";
import { regionalContribution } from "../economy/economy";
import { openLedger } from "../economy/ledger";
import { CAMPAIGN_START } from "../core/time";

/** `guidance`: the cardinal coaches the first weeks (sim/campaign/guidance.ts); `brutal`: no saving
 *  in battle, faster growth (GameState.brutal). Both the player's choice. */
export function newCampaign(
  diff: DifficultyId,
  seed: number,
  guidance = false,
  brutal = false,
): GameState {
  const s: GameState = {
    version: STATE_VERSION,
    seed,
    rng: seed | 0,
    difficulty: diff,
    ...(brutal ? { brutal: true } : {}),
    startTime: CAMPAIGN_START,
    time: CAMPAIGN_START,
    funds: difficulty(diff).startFunds,
    secrecy: 80,
    openWar: false,
    regions: Object.fromEntries(REGIONS.map((r) => [r.id, { support: r.startSupport }])),
    installations: [],
    agents: [],
    staff: [],
    candidates: [],
    aircraft: [],
    operations: [],
    leads: [],
    missions: [],
    sites: [],
    networks: newNetworks(seed),
    exploits: [],
    interrogations: [],
    // Act I: Padova hunts Agnes, so the section starts on her house.
    section: {
      tasks: [
        { id: "task-0", kind: "target", scope: { kind: "house", id: "carcassonne" }, points: 0 },
      ],
    },
    cases: [],
    fallen: [],
    coverUps: [],
    heat: 0,
    lastIncident: null,
    media: {},
    mediaSpent: 0,
    research: { done: [] },
    engineering: { done: [] },
    projects: [],
    bloodlines: newBloodlineStates(seed),
    adversary: {},
    story: newStory(CAMPAIGN_START, seed, guidance),
    assets: [],
    market: newMarket(),
    debtMonths: 0,
    hostileWarned: false,
    nextOperation: {},
    events: [],
    log: [],
    nextId: 1,
    monthIndex: 0,
    monthStartSupport: 0,
    lastReport: null,
    gameOver: null,
    // Opened properly below, once the founding base stands.
    ledger: {
      current: { month: 0, secrecyStart: 0, support: {}, contribution: {}, secrecy: [] },
      previous: null,
    },
  };
  const padova: Installation = {
    id: "ob-padova",
    kind: "base",
    name: "Base Padova",
    regionId: "italy",
    pos: PADOVA,
    readyAt: s.startTime,
    evictionWarned: false,
  };
  s.installations.push(padova);
  foundOrder(s, padova.id);
  s.monthStartSupport =
    Object.values(s.regions).reduce((a, x) => a + x.support, 0) / REGIONS.length;
  s.ledger = { current: openLedger(s, (id) => regionalContribution(s, id)), previous: null };
  addLog(s, "The Ordo Potestatis Vera is reconstituted. May God forgive us what we must do.");
  openingBriefing(s);
  return s;
}
