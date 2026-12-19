// What a thing on the globe is, in a line: for the hover label (everything under the pointer) and the
// pick list when a click lands on several (docs/design/ui.md, the globe).
import { INSTALLATIONS } from "../data/installations";
import { ASSET_KINDS } from "../sim/intel/humint";
import { LEAD_KIND_NAMES } from "../sim/intel/operations";
import { siteTitle } from "../sim/missions/dispatch";
import { covertLabel } from "../sim/campaign/coverups";
import { type GameState, isReady } from "../sim/core/state";

export interface MarkerInfo {
  id: string;
  /** What kind of thing ("Lead", "Nest", "Source"). */
  kind: string;
  /** Which one. */
  label: string;
  /** The list's dot class. */
  dot: string;
  /** Somewhere an aircraft can be sent. */
  destination: boolean;
}

export function markerInfo(g: GameState, id: string): MarkerInfo | null {
  const lead = g.leads.find((x) => x.id === id);
  if (lead)
    return {
      id,
      kind: `Lead: ${LEAD_KIND_NAMES[lead.kind === "double" ? "source" : lead.kind]}`,
      label: lead.title,
      dot: "dot-lead",
      destination: true,
    };
  const site = g.sites.find((x) => x.id === id);
  if (site) return { id, kind: "Site", label: siteTitle(site), dot: "dot-site", destination: true };
  const inst = g.installations.find((x) => x.id === id);
  if (inst)
    return {
      id,
      kind: INSTALLATIONS[inst.kind].name + (isReady(g, inst) ? "" : " (being built)"),
      label: inst.name,
      dot: inst.kind === "sigint" ? "dot-sigint" : "dot-base",
      destination: inst.kind === "base" || inst.kind === "fuel",
    };
  const craft = g.aircraft.find((x) => x.id === id);
  if (craft)
    return { id, kind: "Our aircraft", label: craft.name, dot: "dot-team", destination: false };
  const asset = g.assets.find((x) => x.id === id);
  if (asset)
    return {
      id,
      kind: asset.stage === "contact" ? "Contact" : `Source: ${ASSET_KINDS[asset.kind].name}`,
      label: `${asset.name}, ${asset.city}`,
      dot: `dot-asset${asset.stage === "contact" ? " dim" : ""}`,
      destination: false,
    };
  const c = g.coverUps.find((x) => x.id === id);
  if (c)
    return {
      id,
      // A cover-up, or a source meeting, an agent's call…: they share the list, not the name.
      kind: c.startedAt ? `${covertLabel(c)} under way` : covertLabel(c),
      label: c.title,
      dot: "dot-coverup",
      destination: false,
    };
  const m = g.missions.find((x) => x.id === id);
  if (m) return { id, kind: "Team", label: m.city, dot: "dot-team", destination: false };
  return null;
}

/** The things known among these ids, in order. */
export const markersInfo = (g: GameState, ids: readonly string[]) =>
  ids.map((id) => markerInfo(g, id)).filter((x): x is MarkerInfo => !!x);
