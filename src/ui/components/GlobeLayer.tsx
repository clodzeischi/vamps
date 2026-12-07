import { useEffect, useRef } from "react";
import { regionTints } from "../overlays";
import { REGIONS, regionById, regionByIndex } from "../../data/regions";
import { GlobeView } from "../../render/globe/GlobeView";
import { hasGeoModel } from "../../render/globe/geoModels";
import { coveredRegions, sigintRates } from "../../sim/core/commands";
import { craftRings } from "../../sim/missions/flight";
import { airlineTransfers, covertLeg } from "../../sim/missions/airline";
import { ratlineEnd } from "../../sim/intel/humint";
import { isReady, craftById, isCraftDeployed, type Aircraft } from "../../sim/core/state";
import { setGlobe } from "../globe";
import { focusFor, useStore } from "../store";

/** Full-screen globe behind every screen; follows the store. */
export function GlobeLayer() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const view = new GlobeView(ref.current!);
    setGlobe(view);
    view.onPick = (p, index) => {
      const st = useStore.getState();
      // Ordering an aircraft: anywhere on land is an airfield to fly to.
      if (st.ordering) {
        const region = regionByIndex(index);
        if (!region) return st.notify("Choose somewhere on land.", "bad");
        return st.openDispatch({ kind: "point", pos: p, regionId: region.id }, st.ordering);
      }
      st.select(p, index);
    };
    view.onHover = (index) => useStore.getState().hover(index);
    view.onMarkerPick = (id) => {
      const st = useStore.getState();
      if (st.ordering) return void st.orderTo(id);
      const f = st.game ? focusFor(st.game, id) : null;
      if (f) return st.focusOn(f);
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
      const focusKey = `${s.focus ? s.focus.id : ""}|${s.ordering ?? ""}|${draft ? `${draft.pos.lat},${draft.pos.lon}` : ""}`;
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
        ...g.leads.map((l) => ({ id: l.id, pos: l.pos, kind: "lead" as const })),
        ...g.sites.map((x) => ({
          id: x.id,
          pos: x.pos,
          kind: x.kind === "lair" ? ("lair" as const) : ("site" as const),
        })),
        // Sources: an agent bright, a contact still being developed dimmed.
        ...g.assets.map((a) => ({
          id: a.id,
          pos: a.pos,
          kind: "asset" as const,
          asset: a.kind,
          pending: a.stage === "contact",
        })),
        // Cover-ups: offered or under way, each where the trouble is.
        ...g.coverUps.map((c) => ({ id: c.id, pos: c.pos, kind: "coverup" as const })),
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
      const shown = s.ordering ?? (s.focus?.kind === "aircraft" ? s.focus.id : null);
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
