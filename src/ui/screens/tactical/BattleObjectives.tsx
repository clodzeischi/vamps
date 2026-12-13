// The battle's objectives, top right.
import { nightSight, SIGHT, VAMPIRE_SIGHT } from "../../../tactical/rules";
import {
  agents,
  concealedAgents,
  enemies,
  seenByAgents,
  type Battle,
} from "../../../tactical/battle";
import { ObjectivesText, type ObjectiveLine } from "../../components/Objectives";

/**
 * What the team is here to do, as plain text at the top right: the
 * battle's name and conditions, then each objective, ticked off or failed as
 * it goes.
 */
/** The operatives (not the drones in the air), for the concealment count. */
const operative = (u: { kind: string }) => u.kind !== "drone";

export function Objectives({ b, title, lineName }: { b: Battle; title: string; lineName: string }) {
  const killed = b.units.filter((u) => u.side === "enemy" && !u.alive).length;
  const hostage = b.units.find((u) => u.kind === "hostage");
  const torpor = b.units.filter(
    (u) => u.side === "enemy" && u.alive && u.torpor && seenByAgents(b, u, u),
  ).length;
  const carried = b.loot.filter((l) => l.by).length;
  if (b.dud) return <DudObjectives b={b} title={title} lineName={lineName} />;
  if (b.escape) return <EscapeObjectives b={b} title={title} lineName={lineName} />;
  if (b.rescue) return <RescueObjectives b={b} title={title} lineName={lineName} />;
  if (b.horde) return <HordeObjectives b={b} title={title} lineName={lineName} />;
  if (b.defence) return <DefenceObjectives b={b} title={title} lineName={lineName} />;
  const lines: ObjectiveLine[] = [
    {
      text: `Destroy every thrall and vampire${killed ? ` (${killed} down)` : ""}`,
      state: !enemies(b).length ? "done" : undefined,
      tip: "A vampire in torpor still counts: finish it, burn it, or take it alive.",
    },
  ];
  if (torpor)
    lines.push({
      text: `Finish the vampire${torpor > 1 ? "s" : ""} in torpor before ${torpor > 1 ? "they rise" : "it rises"}`,
    });
  if (hostage) {
    const freed = hostage.side === "agent";
    lines.push({
      text: !hostage.alive
        ? "The prisoner is dead"
        : hostage.evacuated
          ? "The prisoner is out"
          : freed
            ? "Keep the prisoner alive"
            : "Rescue the prisoner",
      state: !hostage.alive ? "failed" : hostage.evacuated ? "done" : undefined,
      tip: "A vampire stands guard over them and never leaves its post. Win with the prisoner alive, or cut them loose (stand next to them) and get them to the landing zone.",
    });
  }
  if (b.devices?.length) {
    const took = b.devices.some((e) => e.found);
    lines.push({
      text: took ? "Their phones and laptops: taken" : "Take their phones and laptops",
      state: took ? "done" : undefined,
      optional: true,
      tip: "They're somewhere in the den's rooms. With the den cleared the team searches it and takes them; withdrawing, only what someone walked over comes out. They, or a vampire taken alive here, are what tells us where the lair is; burn the den with neither and what it knew is gone.",
    });
  }
  if (b.loot.length)
    lines.push({
      text: `Recover the crates: ${carried} of ${b.loot.length} carried`,
      state: carried === b.loot.length ? "done" : undefined,
      optional: true,
      tip: "Walk over one to pick it up; one per operative. With a win the team takes out every crate; withdrawing, only those carried out.",
    });
  lines.push({ text: "Or withdraw: everyone evacuates from the landing zone", optional: true });
  return <Frame b={b} title={title} lineName={lineName} lines={lines} />;
}

/** The waves' line: when the next comes in, or what starts them. */
function wavesLine(b: Battle, before: string): ObjectiveLine {
  const w = b.waves;
  const tip =
    "More of them come in from the edges of the map every other turn, and they know where you are. They never stop: get out.";
  if (!w || w.next === null) return { text: before, tip };
  const n = w.next - b.turn;
  return {
    text:
      n <= 0
        ? "Reinforcements: when this turn ends"
        : n === 1
          ? "Reinforcements: when next turn ends"
          : `Reinforcements: in ${n + 1} turns`,
    tip,
  };
}

/**
 * A rescue: free the prisoners (stand next to them) and get them out through
 * the landing zone; once one is cut loose, waves come in from the edges.
 */
function RescueObjectives({ b, title, lineName }: { b: Battle; title: string; lineName: string }) {
  const hs = b.units.filter((u) => u.kind === "hostage");
  const out = hs.filter((h) => h.alive && h.evacuated).length;
  const dead = hs.filter((h) => !h.alive).length;
  const freed = hs.filter((h) => h.side === "agent").length;
  const one = hs.length === 1;
  const lines: ObjectiveLine[] = [
    {
      text: one
        ? !hs[0]!.alive
          ? "The prisoner is dead"
          : hs[0]!.evacuated
            ? "The prisoner is out"
            : freed
              ? "Get the prisoner out alive"
              : "Free the prisoner"
        : `Free the prisoners and get them out: ${out} of ${hs.length} out${dead ? `, ${dead} dead` : ""}`,
      state: dead === hs.length ? "failed" : out + dead === hs.length && out ? "done" : undefined,
      tip: "A vampire stands guard over them and never leaves its post. Cut them loose (stand next to them); from the next turn they move with the team. Each must reach the landing zone and evacuate.",
    },
    wavesLine(b, "Reinforcements: they'll come once a prisoner is cut loose"),
    {
      text: "Withdraw: everyone evacuates from the landing zone",
      tip: "The battle ends when the team is out: won if a prisoner got out with it.",
    },
  ];
  return <Frame b={b} title={title} lineName={lineName} lines={lines} />;
}

/** A horde: hold the town against every wave, and keep its people alive. */
function HordeObjectives({ b, title, lineName }: { b: Battle; title: string; lineName: string }) {
  const w = b.waves;
  const people = b.units.filter((u) => u.kind === "civilian");
  const alive = people.filter((u) => u.alive).length;
  const beaten = w ? Math.max(0, w.sent - (enemies(b).some((e) => e.wave) ? 1 : 0)) : 0;
  const lines: ObjectiveLine[] = [
    {
      text: `Hold the town: ${beaten} of ${w?.total ?? 0} waves beaten`,
      state: !b.result ? undefined : b.result === "won" ? "done" : "failed",
      tip: "They come in from the edges of the map, more each time, a vampire with them from the second wave at night. Held when the last wave is beaten.",
    },
    w && w.next !== null && (w.total ?? 0) > w.sent
      ? wavesLine(b, "")
      : { text: "The last wave is in", tip: "Beat it and the town is held." },
    {
      text: `Keep the people alive: ${alive} of ${people.length}`,
      // Counted one by one, not passed or failed: red only when there's nobody left to save.
      state: !alive ? "failed" : b.result && alive === people.length ? "done" : undefined,
      optional: true,
      tip: "The feeding party goes for the town's people as well as you. Not all or nothing: each one alive at the end raises the region's support, each one dead lowers it. Holding the town is what wins.",
    },
    { text: "Or withdraw: everyone evacuates from the landing zone", optional: true },
  ];
  return <Frame b={b} title={title} lineName={lineName} lines={lines} />;
}

/** A defence: hold the base, the staff sheltering inside; or, doomed, buy time and get the staff out by the roof. */
function DefenceObjectives({ b, title, lineName }: { b: Battle; title: string; lineName: string }) {
  const w = b.waves;
  const doomed = !!b.defence?.doomed;
  const s = b.units.filter((u) => u.kind === "staff");
  const out = s.filter((u) => u.evacuated && u.alive).length;
  const dead = s.filter((u) => !u.alive).length;
  const beaten = w ? Math.max(0, w.sent - (enemies(b).some((e) => e.wave) ? 1 : 0)) : 0;
  const lines: ObjectiveLine[] = [
    doomed
      ? {
          text: `Hold them as long as you can: ${beaten} wave${beaten === 1 ? "" : "s"} beaten`,
          tip: "There are too many of them, and they keep coming. Every wave held is time for the staff to get up to the roof. Then go: the roof is the only way out.",
        }
      : {
          text: `Hold the base: ${beaten} of ${w?.total ?? 0} waves beaten`,
          state: b.result === "won" ? "done" : undefined,
          tip: "They come in from the edges of the map, more each time, a vampire with them from the second wave at night. The base holds when the last wave is beaten. There's no way out: if the team falls, so does the base.",
        },
    ...(w && w.next !== null && (doomed || (w.total ?? 0) > w.sent) ? [wavesLine(b, "")] : []),
    ...(doomed
      ? [
          {
            text: `Get the staff out: ${out} of ${s.length} out${dead ? `, ${dead} dead` : ""}`,
            state: out === s.length ? ("done" as const) : dead ? ("failed" as const) : undefined,
            optional: true,
            tip: "Scientists, engineers and analysts: they run from cover to cover for the stairs, up to the roof and onto the helipad. You can't order them about; keep the way clear.",
          },
          {
            text: "The fusion centre and the SIGINT room are burning",
            tip: "Imminent capture procedures: what the Order knows is destroyed before it can be taken. Stay out of the fire.",
          },
          { text: "Get out: everyone evacuates from the helipad on the roof" },
        ]
      : [
          {
            text: `Keep the staff alive: ${s.length - dead} of ${s.length}`,
            state: dead ? ("failed" as const) : undefined,
            optional: true,
            tip: "Scientists, engineers and analysts shelter in their rooms. You can't order them about; the enemy will go for them.",
          },
        ]),
  ];
  return <Frame b={b} title={title} lineName={lineName} lines={lines} />;
}

/** An escape: burned at the meeting, the team slips out of an alley and makes for the road out. */
function EscapeObjectives({ b, title, lineName }: { b: Battle; title: string; lineName: string }) {
  const lines: ObjectiveLine[] = [
    {
      text: "Get out: everyone to the road out at the far end",
      tip: "The meeting was a setup and the team got out the back, unseen. They're searching the streets between you and the road out: get there and evacuate. There's nothing to win by fighting.",
    },
    wavesLine(b, "Reinforcements"),
  ];
  return <Frame b={b} title={title} lineName={lineName} lines={lines} />;
}

/**
 * A dud: the hideout is empty. Search it for what they left behind, keep out
 * of the neighbours' sight, and withdraw.
 */
function DudObjectives({ b, title, lineName }: { b: Battle; title: string; lineName: string }) {
  const ev = b.evidence ?? [];
  const found = ev.filter((e) => e.found).length;
  const seen = (b.witnesses ?? []).length;
  const dead = b.units.filter((u) => u.kind === "civilian" && !u.alive).length;
  const lines: ObjectiveLine[] = [
    {
      text: `Search the hideout: ${found} of ${ev.length} found`,
      state: found === ev.length ? "done" : undefined,
      tip: "They moved on and left things behind: one on each floor of the hideout, the cellar too. Walk over one to take it. Two of three say where they went.",
    },
    {
      text: seen
        ? `Seen by ${seen} neighbour${seen === 1 ? "" : "s"}`
        : "Keep out of the neighbours' sight",
      state: seen ? "failed" : undefined,
      optional: true,
      tip: "Every civilian who sees one of ours is a story: secrecy, more for a team in tactical kit. Sneak past their gaze.",
    },
    ...(dead
      ? [{ text: `${dead} civilian${dead === 1 ? "" : "s"} dead`, state: "failed" as const }]
      : []),
    { text: "Withdraw: everyone evacuates from the landing zone" },
  ];
  return <Frame b={b} title={title} lineName={lineName} lines={lines} />;
}

/** The objectives' frame: the title, the conditions (the line, the light, the turn), the lines. */
function Frame({
  b,
  title,
  lineName,
  lines,
}: {
  b: Battle;
  title: string;
  lineName: string;
  lines: ObjectiveLine[];
}) {
  return (
    <div className="battle-objectives">
      <ObjectivesText
        title={title}
        lines={lines}
        conditions={
          <>
            {lineName} ·{" "}
            {b.night ? (
              <span
                data-tip={`In the dark we see ${nightSight(b.moon)} tiles above ground, ${SIGHT} to anything lit; vampires see ${VAMPIRE_SIGHT}`}
              >
                Night, moon {Math.round(b.moon * 100)}%
              </span>
            ) : (
              "Day"
            )}{" "}
            · Turn {b.turn} · {b.side === "agent" ? "our move" : "enemy activity"}
            {concealedAgents(b).some(operative) && (
              <span
                className="concealed"
                data-tip="Operatives the enemy knows nothing of: it neither hunts nor aims at them, their shots are steadier, and a knife from concealment kills a thrall outright. Each is found by an enemy that sees it, or that hears or is hit by what it does; a suppressed shot or a blow that drops its target is silent. A found operative hides again once the pods that knew of it are dead, or after two turns unseen."
              >
                {" "}
                · Concealed {concealedAgents(b).filter(operative).length} of{" "}
                {agents(b).filter(operative).length}
              </span>
            )}
          </>
        }
      />
    </div>
  );
}
