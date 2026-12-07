// What a team goes after: a target's details, the aircraft on the ground at a mission, and who can go.
import { BLOODLINES, bloodlineById } from "../../data/bloodlines";
import { type KitId } from "../../data/kit";
import { postureOf } from "../people/equipment";
import { ownerOf } from "../campaign/bloodlines";
import { type AssetKind } from "../intel/humint";
import {
  isWounded,
  type GameState,
  type LeadKind,
  type Mission,
  type Site,
  type Aircraft,
  isDeployed,
  craftById,
  leadById,
  siteById,
} from "../core/state";
import { type LatLon } from "../core/time";
import { SITE_KINDS } from "./common";

/** A team's posture as it stands, from what each of them carries. */
export const teamPosture = (s: GameState, agentIds: string[]): KitId =>
  postureOf(s.agents.filter((a) => agentIds.includes(a.id)));
interface TargetInfo {
  pos: LatLon;
  title: string;
  city: string;
  regionId: string;
  bloodline: string;
  leadKind: LeadKind | null;
  trap?: true;
  intel: number;
  expiresAt: number;
  missionId: string | null;
  who?: string;
  asset?: AssetKind;
  whoFemale?: boolean;
}

export function targetInfo(
  s: GameState,
  t: { kind: "lead" | "site"; id: string },
): TargetInfo | null {
  if (t.kind === "lead") {
    const l = leadById(s, t.id);
    if (!l) return null;
    const op = s.operations.find((o) => o.id === l.opId);
    return {
      pos: l.pos,
      title: l.title,
      city: l.city,
      regionId: l.regionId,
      bloodline: op?.bloodline ?? ownerOf(l.regionId) ?? BLOODLINES[0]!.id,
      leadKind: l.kind,
      ...(l.trap ? { trap: true as const } : {}),
      intel: l.intel,
      expiresAt: l.expiresAt,
      missionId: l.missionId ?? null,
      ...(l.asset
        ? {
            who: l.who,
            asset: l.asset,
            ...(l.whoFemale !== undefined ? { whoFemale: l.whoFemale } : {}),
          }
        : {}),
    };
  }
  const site = siteById(s, t.id);
  if (!site) return null;
  return {
    pos: site.pos,
    title: siteTitle(site),
    city: site.city,
    regionId: site.regionId,
    bloodline: site.bloodline,
    leadKind: null,
    intel: 0.6,
    expiresAt: site.expiresAt,
    missionId: site.missionId,
  };
}

export const siteTitle = (site: Site) =>
  `${SITE_KINDS[site.kind].name} of the ${bloodlineById(site.bloodline)?.short ?? "?"}, ${site.city}`;

/** Our aircraft on the ground at a mission. */
export const missionCraft = (s: GameState, m: Pick<Mission, "craftIds">): Aircraft[] =>
  m.craftIds.map((id) => craftById(s, id)).filter((a): a is Aircraft => !!a);
/** "CHERUB-1 and CHERUB-2". */
export function missionCraftName(s: GameState, m: Pick<Mission, "craftIds">): string {
  const names = missionCraft(s, m).map((a) => a.name);
  return names.length ? names.join(" and ") : "The team";
}
/** The mission (if any) an aircraft is on the ground at. */
export const missionOf = (s: GameState, aircraftId: string) =>
  s.missions.find((m) => m.craftIds.includes(aircraftId));
/** Operatives aboard the aircraft at a mission: who can go in. */
export const aboardAt = (s: GameState, m: Pick<Mission, "craftIds">) => {
  const ids = new Set(missionCraft(s, m).flatMap((a) => a.aboard));
  return s.agents.filter((a) => ids.has(a.id));
};

/** Fit and at home: who a crew is made of by default (and by the bot). */
export const availableAgents = (s: GameState, baseId: string) =>
  s.agents.filter((a) => a.baseId === baseId && !isDeployed(s, a) && !isWounded(s, a));
