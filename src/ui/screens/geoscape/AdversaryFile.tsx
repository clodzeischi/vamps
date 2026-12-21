// The Archive's Adversary: the enemy's ranks as our teams have met them
// (tactical/adversary.ts). One card a rank, only those met: its picture, and
// the ranges our fights have shown (health, armour, healing, kit, and the harm
// it takes of each kind). No autopsy: what we know, we saw. A house's own
// weaknesses are on its page in Intel, not here.
import { useEffect, useState } from "react";
import type { DamageClass } from "../../../data/ammo";
import { ITEMS, WEAPONS } from "../../../data/equipment";
import { TIERS, type Tier } from "../../../tactical/battle";
import type { RankRecord, Span } from "../../../tactical/adversary";
import { adversaryPortrait } from "../../../render/adversary/portrait";
import { useGame } from "../../store";
import { SectionFile } from "./sources/file";

const ORDER: Tier[] = ["familiar", "thrall", "feral", "vampire", "guard", "elder"];

const CLASSES: { id: DamageClass; name: string; tip: string }[] = [
  { id: "ballistic", name: "Ballistic", tip: "Bullets and blades" },
  { id: "fire", name: "Fire", tip: "Incendiaries, dragon's breath, a burning room" },
  { id: "blast", name: "Blast", tip: "Grenades and rockets" },
  { id: "uv", name: "UV", tip: "Ultraviolet: lances, the Sparkle, UV rounds" },
  { id: "haemolytic", name: "Haemolytic", tip: "Haemolytic rounds, coated blades and bolts" },
  { id: "silver", name: "Silver", tip: "Silver frangible rounds" },
];

const span = (s: Span, unit = "") => (s[0] === s[1] ? `${s[0]}${unit}` : `${s[0]}–${s[1]}${unit}`);
const times = (s: Span) => (s[1] === 0 ? "None" : s[0] === s[1] ? `×${s[0]}` : `×${s[0]}–${s[1]}`);

function Picture({ tier, r }: { tier: Tier; r: RankRecord }) {
  const [url, setUrl] = useState<string | null>(null);
  const w = r.weapons[0];
  // The model in hand, as the battle draws it (setup's heldModel): the item's own, or its id.
  const held = w
    ? ((ITEMS as Partial<Record<string, { model?: string }>>)[w]?.model ?? w)
    : undefined;
  useEffect(() => {
    let live = true;
    void adversaryPortrait({
      tier,
      vampire: TIERS[tier].vampire,
      ...(r.house ? { house: r.house } : {}),
      ...(held ? { held } : {}),
    }).then((u) => live && setUrl(u));
    return () => {
      live = false;
    };
  }, [tier, r.house, held]);
  return (
    <div className="adv-pic">
      {url ? <img src={url} alt={TIERS[tier].name} draggable={false} /> : <span>?</span>}
    </div>
  );
}

function Row({ label, tip, children }: { label: string; tip?: string; children: React.ReactNode }) {
  return (
    <div className="adv-row" data-tip={tip}>
      <span className="adv-label">{label}</span>
      <span className="adv-value">{children}</span>
    </div>
  );
}

function Card({ tier, r }: { tier: Tier; r: RankRecord }) {
  const def = TIERS[tier];
  const weapons = r.weapons.map((w) => WEAPONS[w]?.name ?? w);
  const vests = r.vests.map((v) => ITEMS[v].name);
  return (
    <section className="adv-card" data-testid={`adversary-${tier}`}>
      <Picture tier={tier} r={r} />
      <header className="adv-head">
        <span className="adv-name">{def.name}</span>
        <span className="adv-seen" data-tip="How many our teams have met">
          {r.seen} met
        </span>
      </header>
      <Row label="Health" tip="Full health, of those met">
        {span(r.hp)}
      </Row>
      <Row
        label="Armour"
        tip={
          r.armour
            ? "Taken off each bullet's harm (vests included)"
            : "Not yet seen: hit one with a bullet"
        }
      >
        {r.armour ? span(r.armour) : "?"}
      </Row>
      {def.vampire && (
        <Row
          label="Heals"
          tip={r.regen ? "Health back at the start of its turn" : "Not yet seen healing"}
        >
          {r.regen ? span(r.regen, " a turn") : "?"}
        </Row>
      )}
      {weapons.length > 0 && (
        <Row label="Carries" tip={weapons.join("\n")}>
          {weapons.join(", ")}
        </Row>
      )}
      {vests.length > 0 && (
        <Row label="Wears" tip={vests.join("\n")}>
          {vests.join(", ")}
        </Row>
      )}
      <div className="adv-harm">
        {CLASSES.map((c) => {
          const s = r.response[c.id];
          return (
            <Row
              key={c.id}
              label={c.name}
              tip={`${c.tip}\n${s ? "Harm it takes per point dealt, as seen" : "Not yet seen: hit one with it in sight"}`}
            >
              <span className={s ? (s[1] > 1 ? "adv-weak" : s[1] < 1 ? "adv-tough" : "") : "dim"}>
                {s ? times(s) : "?"}
              </span>
            </Row>
          );
        })}
      </div>
    </section>
  );
}

export function AdversaryFile() {
  const g = useGame();
  const met = ORDER.filter((t) => g.adversary[t]);
  return (
    <SectionFile
      level="cdf"
      org="Ordo Potestatis Vera · The Archive"
      title="The Adversary"
      meta={<span>As our teams have met them</span>}
    >
      <div className="adv-grid">
        {met.map((t) => (
          <Card key={t} tier={t} r={g.adversary[t]!} />
        ))}
      </div>
    </SectionFile>
  );
}
