// The team, as the flight and strike screens show it: who to pick (what they carry, its profile,
// wounds, traits), the posture their kit makes, their aptitudes as kitted, and the light at a place.
import { type CSSProperties } from "react";
import { APTITUDES, type OperatorAptitude } from "../../../data/aptitudes";
import { aptColor, traitsOf, traitValue, agentName } from "../../status";
import { KIT, type KitId } from "../../../data/kit";
import { agentProfile, PLAINCLOTHES_PROFILE } from "../../../sim/people/equipment";
import { teamSkillParts } from "../../../sim/people/skill";
import { GearIcons } from "../../components/Gear";
import { isWounded, isDeployed, type Agent } from "../../../sim/core/state";
import { DAWN, DUSK, formatDate, isNight, localClock, moonPhase } from "../../../sim/core/time";
import { nightSight, SIGHT, VAMPIRE_SIGHT } from "../../../tactical/rules";
import { useGame, useStore } from "../../store";

const hh = (h: number) => `${String(h).padStart(2, "0")}:00`;

/** The local time at a place, and its light: day or night, until when, and at night the moon and
 *  how far it lets us see. `time` is when (now on the ground, or a flight's landing). */
export function LocalConditions({ time, lon }: { time: number; lon: number }) {
  const night = isNight(time, lon);
  const moon = moonPhase(time);
  return (
    <>
      <div className="kv" data-tip="Local solar time there.">
        <span>Local time</span>
        <span>{localClock(time, lon)}</span>
      </div>
      <div
        className="kv"
        data-tip={`Dark from ${hh(DUSK)} to ${hh(DAWN)} local time. In the dark we see 7 tiles at new moon to 11 at full, ${SIGHT} to anything lit; vampires see ${VAMPIRE_SIGHT}. By day they keep indoors.`}
      >
        <span>Light</span>
        <span>
          {night
            ? `Night until ${hh(DAWN)} · ${moon.name.toLowerCase()}, we see ${nightSight(moon.lit)} tiles`
            : `Day until ${hh(DUSK)}`}
        </span>
      </div>
    </>
  );
}

/** The team's posture and profile, from what each of them carries: how it reads in the field (and to
 *  any civilian who sees them). Changed in the Armoury, not here. */
export function PostureSummary({ team, kit }: { team: Agent[]; kit: KitId }) {
  const total = team.reduce((t, a) => t + agentProfile(a), 0);
  return (
    <section>
      <h4
        className="section-title"
        data-tip="Each item they carry adds to an operative's profile. Higher: more secrecy lost for each civilian who sees them, and thralls spot them further off. Change what they carry in the Armoury."
      >
        Profile <span className="tab-count">{total}</span>
      </h4>
      <div className="kv" data-tip={KIT[kit].description}>
        <span>Posture</span>
        <span>{team.length ? KIT[kit].name : "–"}</span>
      </div>
    </section>
  );
}

/** Operatives to pick from: what they carry and its profile, wounds, traits. `free`: who may be picked. */
export function TeamPicker({
  agents,
  picked,
  toggle,
  free,
}: {
  agents: Agent[];
  picked: string[];
  toggle: (id: string) => void;
  free?: (a: Agent) => boolean;
}) {
  const g = useGame();
  return (
    <div className="pick-list">
      {agents.map((a) => {
        const away = free ? !free(a) : isDeployed(g, a);
        const on = picked.includes(a.id);
        return (
          <div key={a.id} className="pick-row">
            <button
              className={`pick${on ? " on" : ""}`}
              disabled={away}
              data-tip={away ? undefined : "Right-click: kit"}
              onClick={() => toggle(a.id)}
              onContextMenu={(e) => {
                e.preventDefault();
                if (!away)
                  useStore.getState().openKit(
                    a.id,
                    agents.filter((x) => (free ? free(x) : !isDeployed(g, x))).map((x) => x.id),
                  );
              }}
            >
              <span className="pick-box">{on ? "✓" : ""}</span>
              <span className="pick-name">
                <span className="pick-who">{agentName(a)}</span>
                {!away && <GearIcons a={a} />}
                {!away && isWounded(g, a) && (
                  <span
                    className="pick-wounded"
                    data-tip={`Wounded: fit ${formatDate(a.woundedUntil)}. Sent now, they fight with the HP they have left.`}
                  >
                    {" "}
                    HP {Math.round(a.hp)}/{a.vitality}
                  </span>
                )}
              </span>
              {away ? (
                <span className="pick-note">In the field</span>
              ) : (
                <span className="pick-stats">
                  <span
                    className={`apt-chip profile-chip${agentProfile(a) > PLAINCLOTHES_PROFILE ? " loud" : ""}`}
                    data-tip="Profile: what they carry, summed. Above 3, tactical."
                  >
                    <i>PRF</i>
                    {agentProfile(a)}
                  </span>
                  {traitsOf("operator").map((x) => (
                    <span
                      key={x.id}
                      title={x.name}
                      className="apt-chip"
                      style={{ "--apt": aptColor(x.id) } as CSSProperties}
                    >
                      <i>{x.short}</i>
                      {traitValue(a, x.id)}
                    </span>
                  ))}
                </span>
              )}
            </button>
          </div>
        );
      })}
    </div>
  );
}

/** "+4" / "−20". */
const signed = (v: number) => (v > 0 ? `+${v}` : `−${-v}`);

/** The team's aptitudes as kitted, one bar each: the number is the people's, then what the kit
 *  and the team's size add or take, so a change is never a mystery. */
export function TeamSkills({ team, kit }: { team: Agent[]; kit: KitId }) {
  return (
    <section>
      <h4
        className="section-title"
        data-tip="Each aptitude: the best member counts 60%, the team's average 40%. The kit, and a team's size, then add or take away."
      >
        The team, as kitted
      </h4>
      <div className="skill-grid">
        {APTITUDES.operator.map((s) => {
          const p = teamSkillParts(team, s.id as OperatorAptitude, kit);
          const v = Math.round(p.total);
          const mod = Math.round(p.kit + p.crowd);
          const why = [
            `## ${s.name}`,
            `~ ${s.covers}`,
            team.length
              ? `The people: ${Math.round(p.people)} (best ${Math.round(p.best)}, average ${Math.round(p.average)}).`
              : "",
            p.kit ? `${KIT[kit].name}: ${signed(p.kit)}.` : "",
            p.crowd < 0 ? `A team of ${team.length} is hard to hide: ${signed(p.crowd)}.` : "",
            p.crowd > 0 ? `A team of ${team.length} fights together: ${signed(p.crowd)}.` : "",
          ]
            .filter(Boolean)
            .join("\n");
          return (
            <div
              key={s.id}
              className="skill"
              data-tip={why}
              style={{ "--apt": aptColor(s.id) } as CSSProperties}
            >
              <span>{s.name}</span>
              <span className="stat-bar">
                <span style={{ width: `${Math.max(0, Math.min(100, v))}%` }} />
              </span>
              <span className="stat-num">{team.length ? v : "–"}</span>
              <span className={`skill-mod${mod < 0 ? " bad" : mod > 0 ? " good" : ""}`}>
                {team.length && mod ? signed(mod) : ""}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
