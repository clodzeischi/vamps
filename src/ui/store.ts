// UI store. The campaign (GameState) is mutated in place by sim/ functions;
// `rev` is bumped after every change so subscribed components re-render.
import { globe } from "./globe";
import { MAX_QUANTITY, type WorkLine } from "../sim/base/research";
import type { ControlTab } from "./control";
import type { ArchiveKey } from "../sim/campaign/archive";
import type { MapOverlay } from "./overlays";
import {
  craftById,
  installationById,
  leadById,
  missionById,
  siteById,
  type Aircraft,
  type Berth,
} from "../sim/core/state";
import { create } from "zustand";
import type { Battle } from "../tactical/battle";
import {
  battleForDefence,
  battleForMission,
  battleOutcome,
  defenceOutcome,
} from "../tactical/campaign";
import { autoResolveDefence, finishDefence } from "../sim/campaign/defence";
import { packBattle, unpackBattle } from "../tactical/save";
import type { DifficultyId } from "../data/difficulty";
import type { InstallationKind } from "../data/installations";
import { regionByIndex } from "../data/regions";
import { saveToSlot, type SlotId } from "../save/storage";
import { newCampaign } from "../sim/campaign/campaign";
import { advance as advanceSim, dismissEvent as dismissSim } from "../sim/core/clock";
import { build as buildSim, buildBlocker, suggestName } from "../sim/core/commands";
import { autoResolveBattle, finishBattle } from "../sim/missions/battles";
import { craftPos, send, type Dest } from "../sim/missions/flight";
import { decide as decideSim } from "../sim/missions/arrival";
import { tactical } from "../sim/missions/plays";
import { leftToTeam } from "../tactical/autocombat";

// In the game, fights wait for the player (tests and the batch simulator auto-resolve), and one
// left to the team is settled as the battle itself (tactical/autocombat.ts).
tactical.on = true;
tactical.team = leftToTeam;
import { regionById } from "../data/regions";
import type { GameState } from "../sim/core/state";
import type { ItemId } from "../data/equipment";
import type { AircraftKind } from "../data/aircraft";
import type { Order } from "../sim/economy/market";
import type { LatLon } from "../sim/core/time";
import { loadSettings, saveSettings, type Settings } from "./settings";

type ScreenId = "menu" | "geoscape" | "skirmish" | "battle";

/** Most of one item a cart holds. */
export const CART_MAX = 99;
const emptyCart = (): Order => ({ items: {}, aircraft: {}, info: [] });

/** While the clock runs, how often the screens catch up with it (real ms). */
const REFRESH_MS = 100;
let refreshedAt = 0;

/** The clock's intervals: game time that passes in a real second. */
export const SPEEDS = [
  { label: "10MIN", long: "10 minutes", gameSecondsPerSecond: 600 },
  { label: "1H", long: "1 hour", gameSecondsPerSecond: 3600 },
  { label: "6H", long: "6 hours", gameSecondsPerSecond: 6 * 3600 },
  { label: "1D", long: "1 day", gameSecondsPerSecond: 24 * 3600 },
] as const;

interface Selection {
  pos: LatLon;
  regionId: string | null;
}

/** A specific thing on the globe the side panel is showing. */
export type Focus = {
  kind: "lead" | "installation" | "site" | "mission" | "coverup" | "aircraft" | "asset";
  id: string;
};

/** Where jets stand on the ground, as one key a place: a base, a station, a target or an airfield. */
export const berthKey = (b: Berth) =>
  b.kind === "field" ? `field:${b.city}:${b.regionId}` : `${b.kind}:${b.id}`;

/** Our jets on the ground, by where they stand. */
export function groundedJets(g: GameState): Map<string, Aircraft[]> {
  const out = new Map<string, Aircraft[]>();
  for (const a of g.aircraft) {
    if (a.flight || !a.at) continue;
    const key = berthKey(a.at);
    out.set(key, [...(out.get(key) ?? []), a]);
  }
  return out;
}

/** The place a picked id opens out to, if jets stand there: a jet on the ground, or a base,
 *  station or target with jets on it. */
function fanOf(g: GameState, ground: Map<string, Aircraft[]>, id: string): string | null {
  const a = g.aircraft.find((x) => x.id === id);
  if (a) return !a.flight && a.at ? berthKey(a.at) : null;
  for (const kind of ["base", "fuel", "lead", "site"] as const)
    if (ground.has(`${kind}:${id}`)) return `${kind}:${id}`;
  return null;
}

/** Which kind of thing an id belongs to, if it still exists. */
export function focusFor(g: GameState, id: string): Focus | null {
  if (g.leads.some((l) => l.id === id)) return { kind: "lead", id };
  if (g.sites.some((x) => x.id === id)) return { kind: "site", id };
  if (g.missions.some((m) => m.id === id)) return { kind: "mission", id };
  if (g.installations.some((i) => i.id === id)) return { kind: "installation", id };
  if (g.coverUps.some((c) => c.id === id)) return { kind: "coverup", id };
  if (g.aircraft.some((a) => a.id === id)) return { kind: "aircraft", id };
  if (g.assets.some((a) => a.id === id)) return { kind: "asset", id };
  return null;
}

export function focusPos(g: GameState, f: Focus): { pos: LatLon; regionId: string } | null {
  switch (f.kind) {
    case "lead":
      return leadById(g, f.id) ?? null;
    case "site":
      return siteById(g, f.id) ?? null;
    case "installation":
      return installationById(g, f.id) ?? null;
    case "coverup":
      return g.coverUps.find((c) => c.id === f.id) ?? null;
    case "asset":
      return g.assets.find((a) => a.id === f.id) ?? null;
    case "mission": {
      const m = missionById(g, f.id);
      return m ? { pos: m.pos, regionId: m.regionId } : null;
    }
    case "aircraft": {
      const a = craftById(g, f.id);
      const b = a && installationById(g, a.baseId);
      return a ? { pos: craftPos(a, g.time), regionId: b?.regionId ?? "" } : null;
    }
  }
}
/** Where an aircraft can be sent among the things on the globe: a lead, a site, a base, a station. */
export function destOf(g: GameState, id: string): Dest | null {
  if (g.leads.some((l) => l.id === id)) return { kind: "lead", id };
  if (g.sites.some((x) => x.id === id)) return { kind: "site", id };
  const i = g.installations.find((x) => x.id === id && (x.kind === "base" || x.kind === "fuel"));
  return i ? { kind: i.kind as "base" | "fuel", id } : null;
}

/** A new installation placed on the globe, waiting for a name and confirmation. */
interface BuildDraft {
  kind: InstallationKind;
  regionId: string;
  pos: LatLon;
  name: string;
}

/** Where in a base the player is: its overview, or one facility (and maybe one thing in it). */
export type BaseView =
  | "overview"
  | "personnel"
  | "hiring"
  | "memorial"
  | "hangars"
  | "workshops"
  | "containment"
  | "stores"
  | "construction";

/** A full screen over the globe; one at a time. A base opens at a facility (and maybe one thing in it). */
type Overlay =
  { kind: "base"; baseId: string; view: BaseView; item?: string } | { kind: ControlTab };
export type OverlayKind = Overlay["kind"];

interface Store {
  screen: ScreenId;
  /** The main menu tab to show (quitting a skirmish lands on Skirmish). */
  menuTab: "new" | "load" | "skirmish" | "settings" | "credits";
  /** A new seed every time a skirmish starts (its setup is settings.skirmish). */
  skirmishSeed: number;
  game: GameState | null;
  rev: number;
  speed: number;
  paused: boolean;
  selection: Selection | null;
  focus: Focus | null;
  /** Whether the focused thing's details are open, a dialog over the globe; else it is only marked. */
  focusOpen: boolean;
  /** The screen open over the globe: a base, the operations dashboard (every agent, aircraft and job),
   *  research, intelligence, covert actions, the dark web or the books. */
  overlay: Overlay | null;
  /** Control's tab last open: the Control button opens on it. */
  lastControl: ControlTab;
  /** Research: the topic shown. */
  researchItem: string | null;
  /** The intelligence screen's tab: the section (analysts, Find, Fix, leads) or the houses (the climb, lairs, the fallen sigils). */
  bloodlinesTab: "section" | "sources" | "houses";
  /** The source whose dossier the Sources tab shows. */
  sourceId: string | null;
  /** The Archive's file shown (sim/campaign/archive.ts). */
  archiveItem: ArchiveKey | null;
  /** The dark web's tab, and the cart (kept while the screen is closed; not saved). */
  marketTab: "buy" | "sell";
  cart: Order;
  /** Each base's workshop work order, jobs and how many, before it's confirmed (not saved). */
  workOrders: Record<string, WorkLine[]>;
  /** The Order's books (Details, from Funds and Secrecy): which tab opens first. */
  detailsTab: "funds" | "support" | "secrecy";
  /** The flight screen, open for a destination (a lead, a site, a base, a refuelling station). */
  dispatch: Dest | null;
  hoverRegion: string | null;
  /** Choosing where to build: the next globe click places it. */
  placing: InstallationKind | null;
  /** The message log, expanded; and the game time it was last read up to. */
  buildDraft: BuildDraft | null;
  /** The map overlay colouring the regions (ui/overlays.ts). */
  mapOverlay: MapOverlay;
  settings: Settings;
  toast: { text: string; tone: "good" | "bad"; id: number } | null;

  /** `guidance`: the cardinal coaches the first weeks. */
  startNew(d: DifficultyId, guidance: boolean, brutal?: boolean): void;
  loadGame(g: GameState): void;
  quitToMenu(): void;
  /** To the main menu without saving: the screen crashed, and the campaign may be why. */
  abandon(): void;
  /** Picks an interval and starts the clock. */
  setSpeed(i: number): void;
  /** The next interval up or down; a paused clock stays paused. */
  stepSpeed(by: 1 | -1): void;
  togglePause(): void;
  advance(realSeconds: number): void;
  select(pos: LatLon, regionIndex: number): void;
  selectRegion(regionId: string, pos: LatLon): void;
  hover(regionIndex: number): void;
  dismissEvent(): void;
  /** Selects a thing and opens its details. */
  focusOn(f: Focus | null): void;
  /** Selects a thing and marks it on the globe, details closed. */
  spotOn(f: Focus): void;
  /** Closes the details, the thing still marked. */
  closeFocus(): void;
  /** Opens a base at a facility, and optionally one agent or aircraft in it. */
  openBase(baseId: string, view?: BaseView, item?: string): void;
  openOperations(): void;
  /** Closes whichever screen is open over the globe. */
  closeOverlay(): void;
  openResearch(item?: string): void;
  showResearchItem(id: string | null): void;
  openBloodlines(tab?: "section" | "sources" | "houses"): void;
  /** The Archive, on a file if given. */
  openArchive(item?: ArchiveKey): void;
  /** A source's dossier, in the Intelligence screen. */
  openSource(id: string): void;
  /** Opens the dark web; with a base, on the Buy tab shipping there. */
  openMarket(shipTo?: string): void;
  setMarketTab(tab: "buy" | "sell"): void;
  /** Sets how many of an item are in the cart (0 takes it out). */
  setCartItem(item: ItemId, n: number): void;
  /** Sets how many of an aircraft are in the cart (0 takes it out). */
  setCartAircraft(kind: AircraftKind, n: number): void;
  /** Puts research data in the cart, or takes it out. */
  toggleCartInfo(id: string): void;
  setCartBase(baseId: string): void;
  clearCart(): void;
  /** Sets how many of a job are on a base's work order (0 takes it off). */
  setWorkLine(baseId: string, projectId: string, n: number): void;
  clearWorkOrder(baseId: string): void;
  openDetails(tab?: "funds" | "support" | "secrecy"): void;
  /** Plans a flight there; `aircraftId` (from an aircraft's "Fly to") is chosen first. */
  openDispatch(to: Dest, aircraftId?: string): void;
  closeDispatch(): void;
  /** The aircraft the flight screen should start with. */
  dispatchCraft: string | null;
  /** A left click on the globe that landed on these markers (nearest first): one is selected; with
   *  several, they fan out of the nearest (picker). */
  pickMarkers(ids: string[]): void;
  /** A right click (Phoenix Point style orders). With a jet selected, a menu at the pointer offers
   *  "Go to" each destination there (a lead, a site, a base, a station), or the land clicked (an
   *  airfield). With none, empty land offers what can be built (buildMenu). */
  orderAt(
    ids: string[],
    land: { pos: LatLon; regionId: string } | null,
    x: number,
    y: number,
  ): void;
  /** A click on several things at once (an event marker standing for several, or markers that
   *  overlap): they fan out of the first, nearest one (JetFans), to be picked one by one. */
  picker: { ids: string[] } | null;
  closePicker(): void;
  /** The markers under the pointer, for the hover label (nearest first). */
  hoverMarkers: string[];
  setHoverMarkers(ids: string[]): void;
  /** Flies an aircraft there (at its base, `crew` boards first); returns whether it went. */
  sendAircraft(aircraftId: string, to: Dest, crew?: string[]): boolean;
  /** Orders for a team waiting on the ground: how, and who goes in. */
  decide(missionId: string, optionId: string, agentIds?: string[]): void;
  /** Runs a sim command; shows its error, or `ok` on success. */
  command(fn: (g: GameState) => string | null, ok?: string): boolean;
  startPlacing(kind: InstallationKind): void;
  cancelPlacing(): void;
  /** The build menu a right click on empty land opens, when no aircraft is selected. */
  buildMenu: { x: number; y: number; pos: LatLon; regionId: string } | null;
  closeBuildMenu(): void;
  /** A right click with a jet selected: "Go to" what's there (the destinations under the pointer,
   *  else the land clicked). */
  orderMenu: {
    x: number;
    y: number;
    ids: string[];
    land: { pos: LatLon; regionId: string } | null;
  } | null;
  closeOrderMenu(): void;
  /** A place with our jets on the ground (berthKey), clicked: it opens into the place and a circle per jet. */
  fan: string | null;
  closeFan(): void;
  /** An operative's kit, in a window over whatever is open (right-click on them anywhere). */
  kit: string | null;
  /** Who ◀ ▶ step through: the list the kit was opened from (a jet's cabin, a team to pick), or null:
   *  wherever the operative is (operativesWith). */
  kitGroup: string[] | null;
  openKit(agentId: string, group?: string[]): void;
  closeKit(): void;
  /** Builds `kind` at `pos`: the naming dialog opens, or a toast says why not. */
  draftBuild(kind: InstallationKind, pos: LatLon, regionId: string): void;
  confirmBuild(name: string): void;
  save(slot: SlotId): void;
  setMapOverlay(id: MapOverlay): void;
  /** Opens Control on a tab (or the last one used). */
  openControl(tab?: ControlTab): void;
  notify(text: string, tone?: "good" | "bad"): void;
  updateSettings(patch: Partial<Settings>): void;
  /** The tactical test ground. */
  openSkirmish(): void;
  /** A mission's battle under the player's command (tactical/campaign.ts). */
  battle: {
    /** The mission whose fight it is ("" for a defence: one of our bases attacked). */
    missionId: string;
    defence?: boolean;
    battle: Battle;
    title: string;
    /** Told apart from an earlier load of the same battle. */ key: number;
  } | null;
  /** Take command of a mission's fight: the one under way if the save has it, else a new one. */
  commandBattle(missionId: string): void;
  /** Saves the battle under way into the campaign, and the campaign to the autosave slot. */
  saveBattle(): string | null;
  autoResolve(missionId: string): void;
  /** Take command of the defence of a base under attack (the one under way, if the save has it). */
  commandDefence(): void;
  /** Leave the defence of a base to whoever is at home. */
  autoDefence(): void;
  /** The battle is over: back to the geoscape, and the mission carries on. */
  endBattle(): void;
}

/** Counts the battles opened, so loading one again starts its screen afresh. */
let battleKey = 0;

export const useStore = create<Store>((set, get) => {
  const touch = () => set({ rev: get().rev + 1 });

  return {
    screen: "menu",
    menuTab: "new",
    skirmishSeed: 0,
    game: null,
    rev: 0,
    speed: 0,
    paused: true,
    selection: null,
    focus: null,
    focusOpen: false,
    overlay: null,
    lastControl: "installations",
    researchItem: null,
    bloodlinesTab: "section",
    archiveItem: null,
    sourceId: null,
    marketTab: "buy",
    cart: emptyCart(),
    workOrders: {},
    detailsTab: "funds",
    dispatch: null,
    picker: null,
    buildMenu: null,
    orderMenu: null,
    fan: null,
    kit: null,
    kitGroup: null,
    hoverMarkers: [],
    hoverRegion: null,
    placing: null,
    dispatchCraft: null,
    buildDraft: null,
    mapOverlay: "none",
    settings: loadSettings(),
    toast: null,

    startNew(d, guidance, brutal = false) {
      const seed = (Math.random() * 2 ** 31) | 0;
      get().loadGame(newCampaign(d, seed, guidance, brutal));
    },
    loadGame(game) {
      set({
        game,
        battle: null,
        screen: "geoscape",
        paused: true,
        speed: 0,
        selection: null,
        focus: null,
        overlay: null,
        cart: emptyCart(),
        workOrders: {},
        dispatch: null,
        hoverRegion: null,
        placing: null,
        buildDraft: null,
        picker: null,
        buildMenu: null,
        orderMenu: null,
        fan: null,
        kit: null,
        kitGroup: null,
        dispatchCraft: null,
        rev: get().rev + 1,
      });
      // A save made mid-battle goes straight back into the battle.
      const fighting = game.missions.find((m) => m.battle?.live);
      if (fighting) get().commandBattle(fighting.id);
      else if (game.defence?.live) get().commandDefence();
    },
    openSkirmish() {
      set({ screen: "skirmish", paused: true, skirmishSeed: Math.floor(Math.random() * 1e6) });
    },
    battle: null,
    commandBattle(missionId) {
      const g = get().game;
      const m = g?.missions.find((x) => x.id === missionId);
      if (!g || !m?.battle) return;
      let resumed: { battle: Battle; title: string } | null = null;
      if (m.battle.live) {
        try {
          resumed = { battle: unpackBattle(m.battle.live.battle), title: m.battle.live.title };
        } catch {
          delete m.battle.live;
        }
      }
      const { battle, title } = resumed ?? battleForMission(g, m);
      set({
        battle: { missionId, battle, title, key: (battleKey += 1) },
        screen: "battle",
        paused: true,
        focus: null,
        selection: null,
      });
      if (!resumed) get().saveBattle();
    },
    commandDefence() {
      const g = get().game;
      if (!g?.defence) return;
      let resumed: { battle: Battle; title: string } | null = null;
      if (g.defence.live) {
        try {
          resumed = {
            battle: unpackBattle(g.defence.live.battle),
            title: g.defence.live.title,
          };
        } catch {
          delete g.defence.live;
        }
      }
      const { battle, title } = resumed ?? battleForDefence(g);
      set({
        battle: { missionId: "", defence: true, battle, title, key: (battleKey += 1) },
        screen: "battle",
        paused: true,
        focus: null,
        selection: null,
      });
      if (!resumed) get().saveBattle();
    },
    autoDefence() {
      const g = get().game;
      if (!g) return;
      const err = autoResolveDefence(g);
      if (err) get().notify(err, "bad");
      touch();
    },
    saveBattle() {
      const { game, battle } = get();
      if (game && battle?.defence && game.defence) {
        game.defence.live = { title: battle.title, battle: packBattle(battle.battle) };
        return saveToSlot(game, "auto");
      }
      const m = battle && game?.missions.find((x) => x.id === battle.missionId);
      if (!game || !battle || !m?.battle) return null;
      m.battle.live = { title: battle.title, battle: packBattle(battle.battle) };
      return saveToSlot(game, "auto");
    },
    autoResolve(missionId) {
      const g = get().game;
      if (!g) return;
      const err = autoResolveBattle(g, missionId);
      if (err) get().notify(err, "bad");
      touch();
    },
    endBattle() {
      const { game, battle } = get();
      if (game && battle) {
        const err = battle.defence
          ? finishDefence(game, defenceOutcome(battle.battle))
          : finishBattle(game, battle.missionId, battleOutcome(battle.battle));
        if (err) get().notify(err, "bad");
        // The autosave mustn't keep the battle that's just been settled.
        else if (!game.gameOver) saveToSlot(game, "auto");
      }
      set({ battle: null, screen: game ? "geoscape" : "menu", paused: true, rev: get().rev + 1 });
    },
    quitToMenu() {
      // A battle under way is saved with the campaign; loading it goes back in.
      if (get().screen === "battle") {
        get().saveBattle();
        set({ battle: null });
      }
      const { game } = get();
      if (game && !game.gameOver) saveToSlot(game, "auto");
      set({
        menuTab: get().screen === "skirmish" ? "skirmish" : "new",
        screen: "menu",
        paused: true,
        selection: null,
        focus: null,
        overlay: null,
        dispatch: null,
        hoverRegion: null,
        placing: null,
        buildDraft: null,
        picker: null,
        buildMenu: null,
        orderMenu: null,
        fan: null,
        kit: null,
        kitGroup: null,
        dispatchCraft: null,
      });
    },
    abandon() {
      set({
        game: null,
        battle: null,
        menuTab: "new",
        screen: "menu",
        paused: true,
        selection: null,
        focus: null,
        overlay: null,
        dispatch: null,
        hoverRegion: null,
        placing: null,
        buildDraft: null,
        picker: null,
        buildMenu: null,
        orderMenu: null,
        fan: null,
        kit: null,
        kitGroup: null,
        dispatchCraft: null,
      });
    },
    stepSpeed(by) {
      set({ speed: Math.max(0, Math.min(SPEEDS.length - 1, get().speed + by)) });
    },
    setSpeed(i) {
      set({ speed: Math.max(0, Math.min(SPEEDS.length - 1, i)), paused: false });
    },
    togglePause() {
      set({ paused: !get().paused, rev: get().rev + 1 });
    },
    advance(realSeconds) {
      const { game, paused, speed } = get();
      if (!game || paused || game.events.length || game.gameOver) return;
      const monthBefore = game.monthIndex;
      const done = advanceSim(game, realSeconds * SPEEDS[speed]!.gameSecondsPerSecond * 1000);
      if (game.monthIndex !== monthBefore) saveToSlot(game, "auto");
      // The globe follows the clock every frame (Geoscape); the screens re-render at most every REFRESH_MS, or at once on an event.
      const now = performance.now();
      if (game.events.length || game.gameOver || (done > 0 && now - refreshedAt >= REFRESH_MS)) {
        refreshedAt = now;
        touch();
      }
    },
    select(pos, regionIndex) {
      const { game, placing } = get();
      if (game && placing) {
        const regionId = regionByIndex(regionIndex)?.id ?? null;
        if (!regionId) return get().notify("Open water: there's nowhere to build there.", "bad");
        return get().draftBuild(placing, pos, regionId);
      }
      set({
        selection: { pos, regionId: regionByIndex(regionIndex)?.id ?? null },
        focus: null,
        fan: null,
      });
    },
    focusOn(focus) {
      const g = get().game;
      if (!g || !focus) return set({ focus: null });
      // A source opens their dossier, a screen of its own (docs/design/ui.md).
      if (focus.kind === "asset") return get().openSource(focus.id);
      const thing = focusPos(g, focus);
      if (!thing) return set({ focus: null });
      set({
        focus,
        // An aircraft is a card beside the globe, which stays live for its orders; the rest a dialog.
        focusOpen: focus.kind !== "aircraft",
        picker: null,
        fan: null,
        selection: { pos: thing.pos, regionId: regionById(thing.regionId) ? thing.regionId : null },
      });
    },
    spotOn(focus) {
      get().focusOn(focus);
      if (get().focus) set({ focusOpen: false });
    },
    closeFocus() {
      set({ focusOpen: false });
    },
    openBase(baseId, view = "overview", item) {
      set({ overlay: { kind: "base", baseId, view, ...(item ? { item } : {}) }, paused: true });
    },
    openOperations() {
      set({ overlay: { kind: "operations" }, lastControl: "operations", paused: true });
    },
    closeOverlay() {
      set({ overlay: null });
    },
    showResearchItem(id) {
      set({ researchItem: id });
    },
    openResearch(item) {
      set({
        researchItem: item ?? get().researchItem,
        overlay: { kind: "research" },
        lastControl: "research",
        paused: true,
      });
    },
    openBloodlines(tab) {
      set({
        bloodlinesTab: tab ?? get().bloodlinesTab,
        overlay: { kind: "bloodlines" },
        lastControl: "bloodlines",
        paused: true,
      });
    },
    openArchive(item) {
      set({
        archiveItem: item ?? get().archiveItem,
        overlay: { kind: "archive" },
        lastControl: "archive",
        paused: true,
      });
    },
    openSource(id) {
      set({
        sourceId: id,
        bloodlinesTab: "sources",
        overlay: { kind: "bloodlines" },
        lastControl: "bloodlines",
        paused: true,
      });
    },
    openMarket(shipTo) {
      set({
        overlay: { kind: "market" },
        lastControl: "market",
        paused: true,
        ...(typeof shipTo === "string"
          ? { marketTab: "buy" as const, cart: { ...get().cart, baseId: shipTo } }
          : {}),
      });
    },
    setMarketTab(tab) {
      set({ marketTab: tab });
    },
    setCartItem(item, n) {
      const items = { ...get().cart.items };
      if (n > 0) items[item] = Math.min(CART_MAX, Math.floor(n));
      else delete items[item];
      set({ cart: { ...get().cart, items } });
    },
    setCartAircraft(kind, n) {
      const aircraft = { ...get().cart.aircraft };
      if (n > 0) aircraft[kind] = Math.min(CART_MAX, Math.floor(n));
      else delete aircraft[kind];
      set({ cart: { ...get().cart, aircraft } });
    },
    toggleCartInfo(id) {
      const info = get().cart.info;
      set({
        cart: {
          ...get().cart,
          info: info.includes(id) ? info.filter((x) => x !== id) : [...info, id],
        },
      });
    },
    setCartBase(baseId) {
      set({ cart: { ...get().cart, baseId } });
    },
    clearCart() {
      set({ cart: { ...emptyCart(), baseId: get().cart.baseId } });
    },
    setWorkLine(baseId, projectId, n) {
      const lines = get().workOrders[baseId] ?? [];
      const k = Math.min(MAX_QUANTITY, Math.floor(n));
      const next: WorkLine[] = lines.some(([id]) => id === projectId)
        ? lines.map(([id, q]): WorkLine => (id === projectId ? [id, k] : [id, q]))
        : [...lines, [projectId, k]];
      set({
        workOrders: { ...get().workOrders, [baseId]: next.filter(([, q]) => q > 0) },
      });
    },
    clearWorkOrder(baseId) {
      const { [baseId]: _, ...rest } = get().workOrders;
      set({ workOrders: rest });
    },
    openDetails(tab) {
      set({
        detailsTab: tab ?? get().detailsTab,
        overlay: { kind: "details" },
        lastControl: "details",
        paused: true,
      });
    },
    openDispatch(target, aircraftId) {
      set({
        dispatch: target,
        dispatchCraft: aircraftId ?? null,
        paused: true,
        picker: null,
        orderMenu: null,
      });
    },
    pickMarkers(ids) {
      const g = get().game;
      if (!g) return;
      const known = ids.filter((id) => focusFor(g, id));
      // Jets on the ground and the place they stand at are one thing to click: it opens out.
      const ground = groundedJets(g);
      const fans = new Set(known.map((id) => fanOf(g, ground, id)));
      const [only] = fans;
      if (known.length && fans.size === 1 && only)
        return set({ picker: null, orderMenu: null, fan: only });
      if (known.length > 1) return set({ picker: { ids: known }, orderMenu: null, fan: null });
      const f = known[0] ? focusFor(g, known[0]) : null;
      set({ picker: null, orderMenu: null, fan: null });
      if (f) get().focusOn(f);
    },
    orderAt(ids, land, x, y) {
      const { game, focus } = get();
      if (!game) return;
      set({ picker: null });
      set({ buildMenu: null, orderMenu: null, fan: null });
      const craft = focus?.kind === "aircraft" ? focus.id : null;
      // No aircraft to order: empty land offers what can be built there.
      if (!craft) {
        if (!ids.length && land) set({ buildMenu: { x, y, ...land } });
        return;
      }
      const dests = ids.filter((id) => destOf(game, id) && id !== craft);
      if (!dests.length && !land) return get().notify("Choose somewhere on land.", "bad");
      set({ orderMenu: { x, y, ids: dests, land: dests.length ? null : land } });
    },
    closePicker() {
      set({ picker: null });
    },
    setHoverMarkers(ids) {
      const now = get().hoverMarkers;
      if (ids.length !== now.length || ids.some((id, i) => id !== now[i]))
        set({ hoverMarkers: ids });
    },
    closeDispatch() {
      set({ dispatch: null });
    },
    sendAircraft(aircraftId, to, crew) {
      const g = get().game;
      if (!g) return false;
      const err = send(g, aircraftId, to, crew);
      if (err) {
        get().notify(err, "bad");
        return false;
      }
      const a = craftById(g, aircraftId)!;
      get().notify(`${a.name} is on its way to ${a.flight?.city ?? "it"}.`, "good");
      set({ dispatch: null, focus: { kind: "aircraft", id: a.id }, focusOpen: false });
      touch();
      return true;
    },
    decide(missionId, optionId, agentIds) {
      const g = get().game;
      if (!g) return;
      const err = decideSim(g, missionId, optionId, agentIds);
      if (err) get().notify(err, "bad");
      touch();
    },
    command(fn, ok) {
      const g = get().game;
      if (!g) return false;
      const err = fn(g);
      if (err) get().notify(err, "bad");
      else if (ok) get().notify(ok, "good");
      touch();
      return !err;
    },
    selectRegion(regionId, pos) {
      set({ selection: { pos, regionId } });
    },
    hover(regionIndex) {
      set({ hoverRegion: regionByIndex(regionIndex)?.id ?? null });
    },
    dismissEvent() {
      const { game } = get();
      if (!game) return;
      dismissSim(game);
      touch();
    },
    startPlacing(kind) {
      set({ placing: kind, buildDraft: null, paused: true, dispatch: null, overlay: null });
    },
    cancelPlacing() {
      set({ placing: null, buildDraft: null });
    },
    closeBuildMenu() {
      set({ buildMenu: null });
    },
    closeOrderMenu() {
      set({ orderMenu: null });
    },
    openKit(agentId, group) {
      set({ kit: agentId, kitGroup: group?.includes(agentId) ? group : null });
    },
    closeKit() {
      set({ kit: null, kitGroup: null });
    },
    closeFan() {
      set({ fan: null });
    },
    draftBuild(kind, pos, regionId) {
      const { game } = get();
      if (!game) return;
      const why = buildBlocker(game, kind, regionId);
      if (why) return get().notify(why, "bad");
      set({
        placing: null,
        buildMenu: null,
        buildDraft: { kind, regionId, pos, name: suggestName(game, kind, regionId, pos) },
        selection: { pos, regionId },
        focus: null,
        paused: true,
      });
    },
    confirmBuild(name) {
      const { game, buildDraft } = get();
      if (!game || !buildDraft) return;
      const err = buildSim(game, buildDraft.kind, buildDraft.regionId, buildDraft.pos, name);
      if (err) return get().notify(err, "bad");
      const inst = game.installations.at(-1)!;
      get().notify(`Construction started: ${inst.name}`, "good");
      set({ buildDraft: null, focus: { kind: "installation", id: inst.id }, focusOpen: false });
      touch();
    },
    save(slot) {
      const { game } = get();
      if (!game) return;
      // A Brutal campaign saves only on the globe.
      if (game.brutal && get().screen === "battle")
        return get().notify("No saving in battle.", "bad");
      get().saveBattle(); // a battle under way goes with it
      const err = saveToSlot(game, slot);
      get().notify(
        err ?? (slot === "auto" ? "Autosaved." : `Saved to slot ${slot}.`),
        err ? "bad" : "good",
      );
    },
    openControl(tab) {
      const t = tab ?? get().lastControl;
      set({ overlay: { kind: t }, lastControl: t, paused: true });
    },
    setMapOverlay(id) {
      set({ mapOverlay: id });
    },
    notify(text, tone = "good") {
      const id = Date.now();
      set({ toast: { text, tone, id } });
      setTimeout(() => {
        if (get().toast?.id === id) set({ toast: null });
      }, 3500);
    },
    updateSettings(patch) {
      const settings = { ...get().settings, ...patch };
      saveSettings(settings);
      set({ settings });
    },
  };
});

/** Re-render on every game change and return the (mutable) game state. */
export function useGame(): GameState {
  useStore((s) => s.rev);
  return useStore.getState().game!;
}

// Dev builds: a handle for browser tests (drive the campaign without clicking through it).
if (import.meta.env.DEV)
  (window as unknown as { __vamps?: unknown }).__vamps = {
    useStore,
    advanceSim,
    sendSim: send,
    decideSim,
    globe,
  };
