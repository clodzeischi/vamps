import { useEffect, useRef } from "react";
import { regionTints } from "../overlays";
import { REGIONS, regionById, regionByIndex } from "../../data/regions";
import { GlobeView } from "../../render/globe/GlobeView";
import { hasGeoModel } from "../../render/globe/geoModels";
import { coveredRegions, sigintRates } from "../../sim/core/commands";
import { craftRings } from "../../sim/missions/flight";
import { airlineTransfers, covertLeg } from "../../sim/missions/airline";
import { ratlineEnd } from "../../sim/intel/humint";
import {
  isReady,
  craftById,
  isCraftDeployed,
  type Aircraft,
  type GameState,
} from "../../sim/core/state";
import type { LatLon } from "../../sim/core/time";
import type { AssetKind } from "../../sim/intel/humint";
import { setGlobe } from "../globe";
import { useStore } from "../store";

type EventMarker = {
  id: string;
  pos: LatLon;
  kind: "lead" | "site" | "lair" | "asset" | "coverup";
  asset?: AssetKind;
  pending?: boolean;
  also?: string[];
};

/** Which of several things at one place is drawn: the most pressing. */
const SHOWN_FIRST: EventMarker["kind"][] = ["lair", "site", "lead", "coverup", "asset"];

/** Leads, targets, sources and cover-ups: several in one city are drawn as one marker (the most
 *  pressing), and a click on it fans them all out (JetFans). */
export function eventMarkers(g: GameState): EventMarker[] {
  const all: (EventMarker & { at: string })[] = [
    ...g.leads.map((l) => ({
      id: l.id,
      pos: l.pos,
      kind: "lead" as const,
      at: l.regionId + l.city,
    })),
    ...g.sites.map((x) => ({
      id: x.id,
      pos: x.pos,
      kind: x.kind === "lair" ? ("lair" as const) : ("site" as const),
      at: x.regionId + x.city,
    })),
    // Sources: an agent bright, a contact still being developed dimmed.
    ...g.assets.map((a) => ({
      id: a.id,
      pos: a.pos,
      kind: "asset" as const,
      asset: a.kind,
      pending: a.stage === "contact",
      at: a.regionId + a.city,
    })),
    // Cover-ups: offered or under way, each where the trouble is.
    ...g.coverUps.map((c) => ({
      id: c.id,
      pos: c.pos,
      kind: "coverup" as const,
      at: c.regionId + c.city,
    })),
  ];
  const byPlace = new Map<string, typeof all>();
  for (const m of all) byPlace.set(m.at, [...(byPlace.get(m.at) ?? []), m]);
  return [...byPlace.values()].map((here) => {
    const [top, ...rest] = [...here].sort(
      (a, b) => SHOWN_FIRST.indexOf(a.kind) - SHOWN_FIRST.indexOf(b.kind),
    );
    const { at: _, ...shown } = top!;
    return rest.length ? { ...shown, also: rest.map((m) => m.id) } : shown;
  });
}

/** Full-screen globe behind every screen; follows the store. */
export function GlobeLayer() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const view = new GlobeView(ref.current!);
    setGlobe(view);
    view.onPick = (p, index) => useStore.getState().select(p, index);
    view.onHover = (index) => useStore.getState().hover(index);
    view.onMarkerHover = (ids) => useStore.getState().setHoverMarkers(ids);
    view.onMarkerPick = (ids) => useStore.getState().pickMarkers(ids);
    // Right click: the selected aircraft's destination (Phoenix Point style).
    view.onOrder = (ids, p, index, x, y) => {
      const region = regionByIndex(index);
      useStore.getState().orderAt(ids, p && region ? { pos: p, regionId: region.id } : null, x, y);
    };

    let lastRev = -1;
    let lastFocus = "";
    let lastOverlay = "";
    const sync = (s: ReturnType<typeof useStore.getState>) => {
      const inGame = s.screen === "geoscape" && !!s.game;
      view.setHidden(s.screen === "skirmish" || s.screen === "battle");
      view.setMode(inGame ? "geoscape" : "menu");
      view.setBloom(s.settings.bloom);
      view.setPlacing(inGame && !!s.placing);
      view.setSelectedRegion(s.selection?.regionId ? regionById(s.selection.regionId)!.index : 0);
      if (!inGame) {
        view.setMarkers([]);
        view.setRings([]);
        view.setRoutes([]);
        view.setFlights([]);
        view.setRegionStates([]);
        view.setRegionTints([]);
        lastRev = -1;
        return;
      }
      const g = s.game!;
      view.setTime(g.time);
      const draft = s.buildDraft;
      const focusKey = `${s.focus ? s.focus.id : ""}|${draft ? `${draft.pos.lat},${draft.pos.lon}` : ""}`;
      if (s.rev === lastRev && focusKey === lastFocus && s.mapOverlay === lastOverlay) return;
      lastRev = s.rev;
      lastFocus = focusKey;
      lastOverlay = s.mapOverlay;
      view.setRegionTints(regionTints(g, s.mapOverlay));
      view.setMarkers([
        ...g.installations.map((i) => ({
          id: i.id,
          pos: i.pos,
          kind: i.kind,
          pending: !isReady(g, i),
        })),
        ...eventMarkers(g),
        // Where the player is about to build.
        ...(draft ? [{ id: "draft", pos: draft.pos, kind: draft.kind }] : []),
      ]);
      const modelOf = (a: Aircraft) => (hasGeoModel(a.kind) ? a.kind : undefined);
      view.setFlights([
        // Our aircraft: in the air along their current leg (at a refuelling stop, there), and on the
        // ground away from home as a dot. Picking one shows the aircraft.
        ...g.aircraft.flatMap((a) => {
          if (a.flight) {
            const leg = a.flight.legs.find((l) => l.end > g.time) ?? a.flight.legs.at(-1)!;
            return [
              {
                id: a.id,
                from: leg.from,
                to: leg.to,
                start: leg.start,
                end: leg.end,
                returning: a.flight.to.kind === "base" && a.flight.to.id === a.baseId,
                model: modelOf(a),
              },
            ];
          }
          if (!isCraftDeployed(g, a)) return [];
          return [
            {
              id: a.id,
              from: a.pos,
              to: a.pos,
              start: 0,
              end: 0,
              returning: false,
              model: modelOf(a),
            },
          ];
        }),
        // Operatives by airline: to a covert job and home (picking one shows the job), and between bases.
        ...g.coverUps.flatMap((c) => {
          const leg = covertLeg(g, c);
          return leg ? [{ ...leg, model: "commercial" as const }] : [];
        }),
        ...airlineTransfers(g).map((leg) => ({ ...leg, model: "commercial" as const })),
      ]);
      // An aircraft's two rings, while it's chosen or being given orders: as far as it can fly on what's in
      // its tanks, and as far as it can fly and still reach fuel.
      const shown = s.focus?.kind === "aircraft" ? s.focus.id : null;
      const craft = shown ? craftById(g, shown) : undefined;
      const rings = [];
      if (craft) {
        const r = craftRings(g, craft, g.time);
        rings.push(
          {
            id: `${craft.id}-reach`,
            center: r.pos,
            radiusNm: r.fuel,
            color: 0xf0a050,
            dashed: true,
            strong: true,
          },
          {
            id: `${craft.id}-back`,
            center: r.pos,
            radiusNm: 0,
            points: r.back,
            color: 0xe8c987,
            dashed: false,
            strong: true,
          },
        );
      }
      view.setRings(rings);
      // Ratlines run from each facilitator to our nearest base.
      view.setRoutes(
        g.assets
          .filter((a) => a.kind === "facilitator" && a.stage === "agent")
          .flatMap((a) => {
            const end = ratlineEnd(g, a);
            return end ? [{ id: a.id, from: a.pos, to: end.pos }] : [];
          }),
      );
      const covered = coveredRegions(g);
      const heard = sigintRates(g);
      const installed = new Set(g.installations.map((i) => i.regionId));
      view.setRegionStates(
        REGIONS.map((r) => ({
          index: r.index,
          coverage: covered.has(r.id) ? 1 : heard.has(r.id) ? 0.45 : 0,
          installed: installed.has(r.id),
          support: g.regions[r.id]?.support ?? 0,
        })),
      );
    };
    sync(useStore.getState());
    const unsubscribe = useStore.subscribe(sync);
    return () => {
      unsubscribe();
      setGlobe(null);
      view.dispose();
    };
  }, []);

  return <div ref={ref} className="globe-layer" />;
}
