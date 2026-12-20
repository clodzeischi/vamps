// What the campaign asks of the player now, act by act (docs/design/story.md).
// Worked out from the state, never stored, and never ahead of what the player knows.
import { AGNES, BLOODLINES, bloodlineById } from "../../data/bloodlines";
import { isDestroyed } from "./bloodlines";
import { lairPinpointed, networkOf } from "../intel/networks";
import { regionById } from "../../data/regions";
import { isCraftDeployed, type GameState } from "../core/state";
import { FALL_TOPIC, inEurope } from "./story";
import { FRONTS } from "./fronts";
import { researched } from "../base/research";
import { holdsHouseSample } from "../base/science";
import { guidanceObjectives } from "./guidance";

export interface Objective {
  text: string;
  state?: "done" | "failed";
  tip?: string;
  optional?: boolean;
}

export function objectives(s: GameState): Objective[] {
  const st = s.story;
  const out: Objective[] = [];
  const net = networkOf(s, AGNES);
  const agnes = bloodlineById(AGNES)!.short;

  if (st.act === 2) {
    // The fronts: each head's fall lifts what its front does to us; their blood makes the silencer.
    for (const f of Object.values(FRONTS)) {
      const head = bloodlineById(f.head)!;
      const lt = f.lieutenant ? bloodlineById(f.lieutenant) : undefined;
      out.push({
        text: `Break ${f.name}: destroy ${head.name.replace(/^The /, "the ")}`,
        state: isDestroyed(s, f.head) ? "done" : undefined,
        tip: lt
          ? `Only ${lt.name.replace(/^The /, "the ")} knows where its elder sleeps: its lair falls first.`
          : "Its lair is found by climbing its network, through all the doubles and false leads it feeds us.",
      });
    }
    out.push({
      text: "Develop the Montségur silencer",
      state: researched(s, "perfecti-strain") ? "done" : undefined,
      tip: "Every other elder's blood, at one base, for the Provirus; then a Perfecti sample for her strain.",
    });
    out.push(
      st.exposed
        ? { text: "Keep the Order secret", state: "failed", tip: "Agnes has exposed the Order." }
        : {
            text: "Keep the Order secret",
            tip: "If secrecy reaches 0, Agnes exposes the Order: open war, and no more stipend.",
          },
    );
    if (s.aircraft.some((a) => isCraftDeployed(s, a) && inEurope(s, a)))
      out.push({ text: "Get our aircraft out of Europe", optional: true });
  } else {
    const won = isDestroyed(s, AGNES);
    // Act I starts with the order and nothing more: what it takes is learned on the way.
    out.push({
      text: st.act === 1 ? "Find and destroy Agnes of Toulouse" : "Destroy Agnes of Toulouse",
      state: won ? "done" : undefined,
    });
    const den = s.sites.find((x) => x.bloodline === AGNES && x.kind === "den");
    const lair = s.sites.find((x) => x.bloodline === AGNES && x.kind === "lair");
    if (lair && !won) out.push({ text: `Assault the ${agnes} lair at ${lair.city}` });
    else if (!won) {
      const lairAt = net.sites.find((x) => x.kind === "lair");
      const narrowed = net.lairIntel.length > 0 && lairAt;
      if (st.act === 3)
        out.push({
          text: narrowed
            ? `Pinpoint her lair: somewhere in ${regionById(lairAt.regionId)?.name ?? "her homelands"}`
            : "Find her lair",
          tip: "Her lieutenants know where she sleeps. We need one of them alive, or at least their phones and laptops.",
        });
      if (den) out.push({ text: `Raid the ${agnes} den in ${den.city}` });
      else if (st.act !== 1 && !lairPinpointed(s, AGNES))
        out.push({
          text: `Find a ${agnes} den`,
          tip: "Her nests answer to someone. What we take from them, and whom, leads up the line.",
        });
      // The archives tell us we need her blood under a microscope; until then we don't know to ask.
      if (st.act === 1 && researched(s, "archives-1") && !researched(s, FALL_TOPIC)) {
        const held = s.installations.some((i) => holdsHouseSample(i, AGNES));
        out.push(
          held || s.projects.some((p) => p.projectId === FALL_TOPIC)
            ? {
                text: "Analyse the Perfecti",
                tip: "Her house's blood is the oldest there is. The laboratory can learn from it what she is.",
              }
            : {
                text: "Bring home a Perfecti tissue sample",
                tip: "A tissue sample taken with a biopsy kit from any of her house (in torpor, or dead and not yet burned), or one of hers brought home alive to containment.",
              },
        );
      }
    }
  }

  // The cardinal's guidance: what he has asked of us lately.
  out.push(...guidanceObjectives(s));

  // Every other house whose lair we have found.
  for (const b of BLOODLINES) {
    if (b.id === AGNES) continue;
    const lair = s.sites.find((x) => x.bloodline === b.id && x.kind === "lair");
    if (lair)
      out.push({
        text: `Assault the ${b.short} lair in ${lair.city}`,
        optional: true,
        tip: "Until it is hit, the house may strike our bases.",
      });
  }
  return out;
}
