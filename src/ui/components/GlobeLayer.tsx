import { useEffect, useRef } from "react";
import { regionTints } from "../overlays";
import { AIRCRAFT, hiredFlight, reachOf } from "../../data/aircraft";
import { REGIONS, regionById } from "../../data/regions";
import { GlobeView } from "../../render/globe/GlobeView";
import { hasGeoModel } from "../../render/globe/geoModels";
import { coveredRegions, sigintRates } from "../../sim/core/commands";
import { missionLeg } from "../../sim/missions/missions";
import { airlineTransfers, covertLeg } from "../../sim/missions/airline";
import { ratlineEnd } from "../../sim/intel/humint";
import { isReady, craftById, installationById } from "../../sim/core/state";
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
      if (st.ordering) return st.notify("Choose a base, a lead or a site.", "bad");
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
      // A hired flight's model by its id, one of ours by its kind.
      const modelOf = (aircraftId: string) => {
        const kind = hiredFlight(aircraftId)?.id ?? craftById(g, aircraftId)?.kind;
        return kind && hasGeoModel(kind) ? kind : undefined;
      };
      view.setFlights([
        ...g.missions.map((m) => {
          const leg = missionLeg(m, g.time);
          return {
            id: m.id,
            from: leg.from,
            to: leg.to,
            start: leg.start,
            end: leg.end,
            returning: m.phase === "returning",
            model: modelOf(m.aircraftId),
          };
        }),
        // Teams flying to join a mission: picking one shows the aircraft.
        ...g.missions.flatMap((m) =>
          (m.wings ?? [])
            .filter((w) => !w.landed)
            .map((w) => {
              const leg = w.legs?.find((l) => l.end > g.time) ?? {
                from: w.from,
                to: m.pos,
                start: w.departAt,
                end: w.arriveAt,
              };
              return {
                id: w.aircraftId,
                from: leg.from,
                to: leg.to,
                start: leg.start,
                end: leg.end,
                returning: false,
                model: modelOf(w.aircraftId),
              };
            }),
        ),
        // Operatives by airline: to a covert job and home (picking one shows the job), and between bases.
        ...g.coverUps.flatMap((c) => {
          const leg = covertLeg(g, c);
          return leg ? [{ ...leg, model: "commercial" as const }] : [];
        }),
        ...airlineTransfers(g).map((leg) => ({ ...leg, model: "commercial" as const })),
        // Ferry flights between bases: picking one shows the aircraft.
        ...g.aircraft.flatMap((a) => {
          const from = a.ferry && installationById(g, a.ferry!.fromBaseId);
          const to = installationById(g, a.baseId);
          return a.ferry && from && to
            ? [
                {
                  id: a.id,
                  from: a.ferry.from ?? from.pos,
                  to: to.pos,
                  start: a.ferry.departAt,
                  end: a.ferry.arriveAt,
                  returning: false,
                  model: modelOf(a.id),
                },
              ]
            : [];
        }),
      ]);
      // Reach rings: how far the jets of each ready base go (with tanks, if any has them).
      const rings = [];
      for (const b of g.installations) {
        if (b.kind !== "base" || !isReady(g, b)) continue;
        const air = g.aircraft.filter((a) => a.baseId === b.id);
        if (air.length)
          rings.push({
            id: `${b.id}-reach`,
            center: b.pos,
            radiusNm: Math.max(...air.map(reachOf)),
            color: 0xe8c987,
            dashed: false,
            strong: s.focus?.id === b.id,
          });
      }
      // Refuelling stations: how far a jet can go on from there.
      if (g.aircraft.length)
        for (const f of g.installations)
          if (f.kind === "fuel" && isReady(g, f))
            rings.push({
              id: `${f.id}-reach`,
              center: f.pos,
              radiusNm: AIRCRAFT.jet.reachNm,
              color: 0xf0a050,
              dashed: true,
              strong: s.focus?.id === f.id,
            });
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
