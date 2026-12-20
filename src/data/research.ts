// The research and engineering tree. Research costs scientist-days; engineering
// costs engineer-days plus materials, drawn as the work is done. Effects are
// applied in sim/base/research.ts (look for the project id).
//
// A research topic reads as a report (docs/design/base.md, "The research
// screen"): the proposal before the work, which only hints at what it might
// give; the findings and the plain outcome once it's done.

import type { Requirement } from "./aptitudes";
import { ITEMS, ITEM_IDS, type ItemId } from "./equipment";
import { BLOODLINES } from "./bloodlines";
import { AMMO, AMMO_IDS, CALIBRES } from "./ammo";

export type ProjectKind = "research" | "engineering";
/** Rooms some topics need (docs/design/research.md, "Rooms"). */
export type StudyRoom = "bsl4";
export const STUDY_ROOM_WORDS: Record<StudyRoom, string> = {
  bsl4: "a BSL-4 suite",
};
/** Material a project needs on hand before it can start. */
export type Need =
  | "vampire-material"
  | "thrall-captive"
  | "vampire-captive"
  | "free-hangar"
  | "jet-tanks"
  | "jet-surgery"
  /** A feral vampire's tissue sample, of any house. */
  | "feral-sample"
  /** A refined vampire's or an elder's tissue sample of this house. */
  | `sample:${string}`
  /** An elder's tissue sample of this house. */
  | `elder:${string}`
  /** An elder's sample of every house but hers (the Provirus), all at one base. */
  | "elders";
/** A file's marking (research reports, the section's files), and a paragraph's. `restricted`: nothing
 *  in it says what the enemy is, so it can be released. `cdf`: vampire specifics and the Church's
 *  internal business, for the Congregation's eyes only. `opv`: highly sensitive, the Order's alone
 *  (HUMINT sources, SIGINT traffic, targeting). A file carries the highest marking of its paragraphs;
 *  unset on a research topic: restricted. */
export type Classification = "restricted" | "cdf" | "opv";

export const CLASSIFICATION_WORDS: Record<Classification, string> = {
  restricted: "RESTRICTED",
  cdf: "CDF ONLY",
  opv: "OPV ONLY",
};

/** Portion marks, one per paragraph: (R), (CDF), (OPV). */
export const PORTION_MARKS: Record<Classification, string> = {
  restricted: "R",
  cdf: "CDF",
  opv: "OPV",
};

export interface ProjectDef {
  id: string;
  kind: ProjectKind;
  name: string;
  /** Research: the proposal, shown before and after; it hints at the benefit, never names it.
   *  Engineering: the work order. */
  proposal: string;
  /** What it gives, plainly ("Wounded operatives heal half as fast again."). Research: shown only once
   *  done. Engineering: shown on the work order. */
  outcome: string;
  /** Research: what the scientists found, shown once done. Engineering: the line when it's made. */
  findings: string;
  /** Research: the report's assessment and recommendation, in the section's voice (shown once done). */
  assessment?: string;
  /** Research: the releasable portion, marked (R) in the report however the rest is marked: the same
   *  science written with every trace of the enemy taken out, as a civil application. This paragraph,
   *  and only this, is what a buyer gets (`trade.buyer`), so a topic sold must have one. */
  release?: string;
  classification?: Classification;
  /** Staff-days of work. */
  points: number;
  /** Materials (engineering): drawn as the work is done, times the team's waste (sim/base/engineering.ts). */
  cost: number;
  /** Engineering: what the job asks of the engineers (weights over their aptitudes, adding to 1). */
  skills?: Requirement;
  /** Research that must be done first. */
  requires: string[];
  /** Also needs this many of these done (none does now; kept for the tree to use). */
  requiresAny?: { of: string[]; n: number; grand?: number };
  /** Engineering: the share of a sample (the one `needs` names) each unit uses up. */
  consumes?: number;
  needs?: Need;
  /** A room the work needs: at a base with it and a scientist (and the material there, if any). */
  room?: StudyRoom;
  /** Can be done again (interrogations); engineering ones are ordered in quantity. */
  repeatable?: boolean;
  /** Equipment: each unit made goes into the base's armoury. */
  item?: ItemId;
  /** How many a unit of work makes (rounds: a batch, data/ammo.ts); one if left out. */
  yields?: number;
  /** Feeder items: taken from the base's armoury for each unit when it's ordered (a suppressed rifle starts as a rifle). */
  inputs?: Partial<Record<ItemId, number>>;
  /** On the dark web (sim/economy/market.ts). `public`: science the world already has, bought there as
   *  information. Otherwise ours alone: sold once to `buyer`, at a cost in secrecy, and public some
   *  weeks later. Unset: never traded. */
  trade?: { public: true } | { buyer: string; secrecy: number };
}

/** The archive each house's History reads (docs/design/research.md, "The houses' lore"). */
const HISTORIES: Record<string, string> = {
  ashgrove: "the Salem examinations, the 1692 files of the Court of Oyer and Terminer,",
  huaca: "the Archbishop of Lima's trials for the extirpation of idolatry, 1610–1660,",
  carcassonne: "the Doat collection, the inquisitors' records of Languedoc,",
  sahel: "the Timbuktu manuscripts of the Ahmed Baba Institute",
  jade: "the archive of the Jinyiwei, the Ming Embroidered Uniform Guard,",
  nullarbor: "the archive of the VOC in The Hague",
};

/** What each elder's sequence shows: where and when the house split from the root (its Lineage). */
export const LINEAGES: Record<string, string> = {
  ashgrove:
    "Sister line to the Nullarbor Kin. Both split from the Perfecti around 1636–40, and their copies are near-identical. The mutations match the English Separatist congregation at Amsterdam, which Josiah Ashgrove left for New England in 1636.",
  huaca:
    "Split from the Perfecti about 1620 at Potosí, following the Genoese credit lent against its silver. The Perfecti held banking interests then and still do.",
  carcassonne:
    "Closest to the root. Every house descends from one infection, and the Perfecti's is the oldest surviving branch. Its elders' mutations count back to 1244.",
  sahel:
    "Split around 1340 through Majorca, whose Jewish cartographers and Catalan traders dealt with the Mali empire. This is the oldest split outside Europe.",
  jade: "Split from the Perfecti about 1575, not in the thirteenth century as the Court's own histories claim. The mutations match Portuguese Macau, not the Silk Road.",
  nullarbor:
    "Sister line to Ashgrove, split at Amsterdam around 1640. Cornelis Vos carried it there before the VOC posted him east. The two lines have had no contact since.",
};

/** Lasting boosts to the section's disciplines from research: its aptitude in each counts this much
 *  higher (docs/design/intelligence.md, section 7). */
export const DISCIPLINE_BOOSTS: Record<
  string,
  Partial<Record<"osint" | "humint" | "sigint" | "ci", number>>
> = {
  cryptanalysis: { sigint: 0.1 },
  psychophysiology: { ci: 0.1 },
  "stable-isotopes": { osint: 0.1 },
  "fournier-register": { humint: 0.1 },
};

/** The gun a calibre needs that research opens: its rounds wait for it (no bolts before the crossbow). */
const GUN_OF: Partial<Record<keyof typeof CALIBRES, ItemId>> = {
  bolt: "crossbow",
  capacitor: "excimer-lance",
  "338": "cadex",
};

/** Rounds in the workshop: a batch of each type (a box of small-arms rounds, eight bolts; rockets one at a time). */
const AMMO_PROJECTS: ProjectDef[] = AMMO_IDS.filter(
  (id) => !id.startsWith("silencer-") && id !== "montsegur-silencer",
).map((id) => {
  const a = AMMO[id];
  const batch = CALIBRES[a.calibre].batch;
  const chemical = a.class === "haemolytic" || !!a.chelation;
  return {
    id: `make-${id}`,
    kind: "engineering",
    name: batch > 1 ? `${a.name} (${batch})` : a.name,
    skills: chemical ? { chemistry: 1 } : { ballistics: 1 },
    points: a.calibre === "84mm" || a.calibre === "capacitor" ? 4 : a.calibre === "bolt" ? 1.5 : 2,
    cost: Math.round(batch * a.cost * 0.6),
    requires: [
      ...new Set(
        [a.requires, GUN_OF[a.calibre] && ITEMS[GUN_OF[a.calibre]!].requires].filter(
          (x): x is string => !!x,
        ),
      ),
    ],
    repeatable: true,
    item: id,
    yields: batch,
    outcome: `${batch > 1 ? (a.calibre === "battery" || a.calibre === "capacitor" || a.calibre === "bolt" ? `${a.name} (${batch})` : `${batch} rounds of ${a.name}`) : a.name}, into the armoury.`,
    proposal: a.description,
    findings: `${a.name} in the armoury.`,
  };
});

const WRITTEN: ProjectDef[] = [
  // ----- Research -----
  // ----- The spine (docs/design/research.md, "The spine") -----
  {
    id: "archives-1",
    kind: "research",
    name: "Vatican Digital Archives I",
    skills: { humanities: 1 },
    points: 45,
    cost: 0,
    requires: [],
    classification: "cdf",
    proposal:
      "The Order has no reliable account of the enemy it is fighting: what one generation of inquisitors knew, the next lost. Digitisation of the Apostolic Archive now covers the Languedoc fonds, among them the Montségur registers of 1244–46, never reviewed for operational content. We need to know what the inquisitors knew, and how they took material from the affected for study. This study will review the registers for descriptions of the condition, its transmission and their methods.",
    findings:
      "The Montségur registers of 1244–46 describe the condition now observed in the field. Affected Perfect survived mortal wounds, refused food and sickened in daylight. A fever passed from them to two guards. The accounts of the burning record fewer bodies than prisoners. Confirming the condition requires a tissue sample, kept cold, from an affected individual.",
    assessment:
      "We assess with high confidence that the condition recorded at Montségur is the one the Order now faces, and that it has been transmitted continuously since. The registers contain no further usable detail. Recommend that teams be equipped to take tissue from the next body they recover, and that containment be considered for a live subject.",
    outcome:
      "The condition can be worked as a problem of science, not of faith alone. The workshops can make biopsy kits: an operative next to a vampire's body takes a tissue sample for the laboratories.",
  },
  {
    id: "archives-2",
    kind: "research",
    name: "Vatican Digital Archives II",
    skills: { humanities: 1 },
    points: 45,
    cost: 0,
    requires: ["archives-1"],
    classification: "cdf",
    proposal:
      "Reports from outside Europe describe the same signs, and read less like scattered incidents than the work of one organisation. If the enemy operates beyond Europe, we need to reach it there. This study will trace those reports through the later fonds (nuncios' letters, missionary reports, merchants' confessions) by place and date.",
    findings:
      "The reports describe six separate lines on four continents. Each began on a trade route, namely the trans-Saharan salt road, Portuguese Macau, the silver of Potosí and Dutch shipping. In each account a woman from the Languedoc is present when the line begins. All six are beyond the current range of Order aircraft (2,600 nautical miles). Extended-range tanks of the type fitted to tanker aircraft would increase it substantially.",
    assessment:
      "The houses operate worldwide; the Order does not. Houses outside Europe are currently beyond any response. Recommend extended-range tanks as the first engineering priority, and bases on the continents named in the reports.",
    outcome:
      "The vampires are organised in ancient houses, with hierarchy and discipline. The workshops can fit extended-range tanks to a jet (reach 3,600 nm).",
  },
  {
    id: "vampire-physiology-2",
    kind: "research",
    name: "Vampire Physiology II",
    skills: { biology: 0.7, physics: 0.3 },
    points: 90,
    cost: 0,
    requires: ["vampire-physiology"],
    classification: "cdf",
    proposal:
      "Fire and daylight destroy them when small arms do not, and a vampire dropped in torpor rises again within minutes. Neither mechanism is understood. We need both understood before we can build weapons around them, or hold the virus safely. This study will examine their skin under controlled light and their metabolism in torpor.",
    findings:
      "Free porphyrins in the skin absorb light at specific wavelengths and convert surrounding oxygen into reactive species that destroy the cell. Daylight causes this damage slowly. Fire causes thermal damage faster than repair can reverse it. Torpor is the repair process drawing on all reserves; the heart rate falls to a few beats a minute while stores are spent on tissue. A subject roused early is measurably weaker. One left undisturbed recovers fully.",
    assessment:
      "Two exploitable failures are confirmed. They cannot repair light or fire damage fast enough, and they cannot avoid torpor when badly injured. A vampire in torpor is helpless until it wakes. Recommend that work on fire, their senses and torpor proceed without delay.",
    outcome:
      "We understand why light and fire destroy them, and what the sleep is. Fire, their senses and their sleep can now be studied, and containment of the live virus.",
  },
  {
    id: "biocontainment",
    kind: "research",
    name: "Biocontainment",
    skills: { biology: 1 },
    points: 150,
    cost: 0,
    requires: ["vampire-physiology-2", "palaeography"],
    classification: "cdf",
    proposal:
      "The 1244 records report transmission from prisoners to guards. The virus cannot be studied on an open bench, and every further step in the virology waits on a laboratory that can hold it. We need that laboratory. This study will establish the protocols, equipment and training required for maximum containment, and specify a suite to house them.",
    findings:
      "The virus survives outside a host for hours, not days. It is transmitted through blood, and through saliva into a wound; it is not airborne. That is sufficient to make any open bench a contamination risk. Protocols for a containment suite have been written and staff trained to them.",
    assessment:
      "With the protocols in force, the risk to laboratory staff is assessed as low, provided they are followed without exception. A single breach could infect a scientist. Recommend that live virus be handled only in a suite built to standard, with no exceptions for urgency.",
    outcome: "We can handle live virus safely. The Provirus can now be studied.",
  },
  {
    id: "provirus",
    kind: "research",
    name: "The Provirus",
    needs: "elders",
    skills: { biology: 1 },
    points: 250,
    cost: 0,
    requires: ["biocontainment", "sensory-physiology"],
    room: "bsl4",
    classification: "cdf",
    proposal:
      "Each house's copy of the virus is incomplete: centuries of repair have overwritten parts of every one. The elders carry the oldest copy their house holds, and together they may restore the original. We need that original to strike at what every house shares. This study will sequence the provirus in full from the elders of every house but hers, and place the copies on one tree.",
    findings:
      "It is a retrovirus, integrated into every host cell, that redirects the body's repair. In a bitten person it is fatal over time; in a convert it remodels the body instead. The deciding factor lies outside the virus. Each house's copy differs in a small number of genes, and those differences mark where each house is vulnerable.",
    assessment:
      "Each house is vulnerable where its copy differs from the original, and every house shares what the original carries. Recommend work on agents against the shared repair enzymes, and that her own strain be assembled from her house's tissue as soon as it is held.",
    outcome:
      "We can read the virus, and each elder's copy places its house on the tree. Her own strain, and agents against what every house shares, can now be studied.",
  },
  {
    id: "palaeography",
    kind: "research",
    name: "Vatican Digital Archives III",
    skills: { humanities: 1 },
    points: 80,
    cost: 0,
    requires: ["archives-2"],
    classification: "cdf",
    proposal:
      "The houses' beginnings are recorded in court records, chronicles and ledgers written in scripts our staff cannot read, and the inquisitors who kept those records held some of the affected alive for questioning. We need to know where each house came from, and how a live subject was held. This study will train historians in those hands and read the houses' origins and the inquisitors' custody records.",
    findings:
      "Staff can now read secretary hand, court hand, Gothic book hands, Ming clerical script and Ajami. The archives holding each house's records are identified.",
    assessment:
      "Each house's history is now readable. The folklore in those records is unreliable but not empty; it preserves what drove each house off in the past. Recommend that each house be analysed from its own tissue as samples come in, and that containment be prepared for a live subject.",
    outcome:
      "The origins of the lesser houses and their masters. Containment can be built, to hold a vampire alive.",
    trade: { public: true },
  },
  // Each house's Analysis: its sample sequenced, its weaknesses known, its silencer bolts. The next
  // step in each house's branch needs a sample of the house too (docs/design/research.md, "The houses").
  ...BLOODLINES.map((b): ProjectDef => ({
    id: `analysis-${b.id}`,
    kind: "research",
    name: `Analysis: ${b.short}`,
    skills: { biology: 1 },
    points: 55,
    cost: 0,
    requires: ["vampire-physiology"],
    needs: `sample:${b.id}`,
    classification: "opv",
    proposal: `Teams go into ${b.name}'s sites briefed on rumour, and each house fights differently. We need its weaknesses confirmed, and a means of keeping its vampires down. This study will sequence the virus from a sample of its vampires, compare it with the other houses' copies, and read ${HISTORIES[b.id] ?? "the records"} for what drove them off in the past.`,
    findings: `${b.name}'s copy of the virus is sequenced, and ${HISTORIES[b.id] ?? "the records"} bear it out. Its light band, its weaknesses and its response to silver are recorded on the Bloodlines screen. Antisense strands built against its repair genes, delivered in a bolt head, leave a vampire of the house without its armour and unable to rise.`,
    assessment: `Operations against ${b.name} can now be planned against confirmed weaknesses rather than rumour. Each silencer bolt consumes sample material and works on this house alone. Recommend that every base in its reach stock the munitions its weaknesses call for, and that teams be briefed before contact.`,
    outcome: `${b.name}'s strengths and weaknesses are confirmed. The workshops can make silencer bolts against its vampires, a quarter of a sample each.`,
  })),
  {
    id: "spiritual-exercises",
    kind: "research",
    name: "The Spiritual Exercises",
    skills: { psychology: 1 },
    points: 100,
    cost: 0,
    requires: [],
    classification: "cdf",
    proposal:
      "The 1244 depositions describe guards whose will was taken from them, and our operatives report the same. Morale erodes with every operation they cannot speak of at home. We need operatives who hold steady under both. The Spiritual Exercises of Ignatius train attention to one's own mental states, and have sustained Jesuits in comparable conditions. This study will adapt them as a programme for all field personnel.",
    findings:
      "The four-week Exercises were condensed into a ten-day programme of examen and composition of place, taught as drill. Trained operatives detect the onset of outside influence and hold against it longer.",
    assessment:
      "The effect is modest, measurable and lasting. Trained operatives resist the houses' influence better. Recommend inclusion in every recruit's formation.",
    outcome: "Every operative and every recruit from now on: +5 Faith.",
  },
  {
    id: "thrall-dependence",
    kind: "research",
    name: "Thrall dependence",
    skills: { psychology: 0.5, biology: 0.5 },
    points: 120,
    cost: 0,
    requires: ["vampire-physiology"],
    needs: "thrall-captive",
    classification: "cdf",
    proposal:
      "Thralls are held to their master by its blood, and every one we capture is lost to us as a source. A thrall deprived of that blood shows withdrawal. We need a way to turn them. This study will observe a thrall held in containment to establish the craving, its duration and the subject's willingness to cooperate in exchange for relief.",
    findings:
      "The master's blood carries opioid-like peptides, as their bite does. A thrall cut off from it follows the course of opioid withdrawal, and can be approached as an addicted subject would be, through the craving and through shame. The withdrawal timeline identifies the best point to make an offer.",
    assessment:
      "A thrall in custody is in withdrawal, and the craving gives the interrogator leverage. An offer timed to the withdrawal curve can turn a thrall that would otherwise return to its master. Recommend that the withdrawal timeline be issued to all officers who interrogate thralls.",
    outcome:
      "Turning a thrall is easier: it takes an interrogator above 120 (Tradecraft and Insight together), not 150.",
  },
  {
    id: "pastoral-theology",
    kind: "research",
    name: "Pastoral theology",
    skills: { psychology: 0.5, humanities: 0.5 },
    points: 150,
    cost: 0,
    requires: ["spiritual-exercises", "thrall-dependence"],
    classification: "cdf",
    proposal:
      "Operatives return from the field with lasting psychological effects. Released thralls return to families who do not know what happened to them, and their communities draw their own conclusions. We need to care for both, and to be seen to. This study will develop a pastoral programme and specify a chapel to house it.",
    findings:
      "Confession, spiritual direction and a rule of life stabilise operatives between deployments. A released thrall received by a trained priest returns home with a favourable view of the Church, and expresses it locally.",
    assessment:
      "Cost is one room and one priest per base. The return is steadier operatives, and released thralls who improve local support. Both effects accumulate. Recommend a chapel with permanent staff at each base.",
    outcome:
      "A chapel can be built: operatives gain 1 Faith for each whole week at home with one, to 70. A thrall released goes home and raises support in its region.",
  },
  {
    id: "sensory-physiology",
    kind: "research",
    name: "Vampire Physiology III",
    skills: { biology: 0.6, psychology: 0.4 },
    points: 80,
    cost: 0,
    requires: ["vampire-physiology-2"],
    classification: "cdf",
    proposal:
      "Their senses are their advantage at night: they see and hear what we cannot, and our teams are found before they find. Senses that acute are prone to overload. We need a way to turn that sensitivity against them. This study will look for the point where the advantage becomes a weakness.",
    findings:
      "Their retinas are almost entirely rod cells, backed by a reflective layer (tapetum lucidum). A flicker at the right frequency saturates them and causes several seconds of disorientation. Their hearing extends well into the high frequencies. A flashbang disorients people; a strobe tuned to their retina disorients vampires. Susceptibility varies by house.",
    assessment:
      "Their senses can be overloaded by the right flicker or the right noise, and some houses are far more susceptible than others. Recommend strobes against vampires and flashbangs against thralls, and that each house's susceptibility be noted in mission planning.",
    outcome:
      "The workshops can make strobes, which dazzle vampires, and flashbangs, which stun thralls.",
  },
  {
    id: "haemolytic-chemistry",
    kind: "research",
    name: "Haemolytic chemistry",
    skills: { biology: 1 },
    points: 200,
    cost: 0,
    requires: ["haematology"],
    classification: "cdf",
    proposal:
      "Finishing a vampire in torpor means reaching the body, often under fire, with an injection that coagulates its blood. We need the same agent delivered at range, and quietly. This study will develop a means of delivering it by round or bolt.",
    findings:
      "A frangible round with a gelling core loses some energy in fragmentation but leaves the agent in the wound. The target slows as its blood thickens, and one that enters torpor with the agent present does not recover. A crossbow bolt delivers a larger dose, without report.",
    assessment:
      "For the first time an inflicted wound outlasts their repair. A vampire that enters torpor with the agent in its blood does not recover. Recommend haemolytic rounds as standard issue where vampires are expected, and the crossbow where a team must operate quietly.",
    outcome:
      "The workshops can make haemolytic magazines, the crossbow and haemolytic bolts. A vampire hit by them loses time, and one they drop never rises.",
  },
  {
    id: "metalloporphyrins",
    kind: "research",
    name: "Metalloporphyrins",
    skills: { biology: 0.6, physics: 0.4 },
    points: 300,
    cost: 0,
    requires: ["haematology", "provirus"],
    classification: "cdf",
    proposal:
      "A vampire dropped by gunfire rises again unless someone reaches the body. Their repair depends on haem, and the provirus has altered the enzymes that make and break it down. We need a wound that keeps them down. A porphyrin with a substituted metal centre may block those enzymes. This study will identify one and test its delivery at close quarters and at range.",
    findings:
      "Tin protoporphyrin binds the repair enzyme irreversibly. Applied to a blade or a bolt, it doubles the harm of the wound, and a vampire that enters torpor with it in the blood does not recover. It is the first silent means of killing them.",
    assessment:
      "This gives a silent kill at blade's reach or bolt range, a distance few teams will want to close. Recommend that coated weapons be issued to operatives trained for the approach.",
    outcome:
      "The workshops can make the coated knife and coated bolts: silent, double harm to vampires, and the ones they drop never rise.",
  },
  {
    id: "torpor-metabolism",
    kind: "research",
    name: "Torpor metabolism",
    skills: { biology: 1 },
    points: 140,
    cost: 0,
    requires: ["sensory-physiology"],
    classification: "cdf",
    proposal:
      "Finishing a vampire in torpor takes time a team in contact does not have. In torpor the heart slows to a few beats a minute, and where the blood pools determines where an injection acts fastest. We need it done quicker. This study will map their circulation in torpor.",
    findings:
      "In torpor, blood pools in the great veins of the trunk. An injection there, rather than into a limb, reaches the heart within seconds.",
    assessment:
      "Speed matters when finishing a vampire in a room where others are still active. Recommend that all operatives be drilled on the trunk injection site.",
    outcome: "Finishing a vampire in torpor takes 5 TU less.",
  },
  {
    id: "vampire-sedation",
    kind: "research",
    name: "Vampire sedation",
    skills: { chemistry: 0.6, biology: 0.4 },
    points: 140,
    cost: 0,
    requires: ["sensory-physiology"],
    needs: "vampire-material",
    classification: "cdf",
    proposal:
      "Every vampire we drop dies or rises; none has been brought home alive. Their blood breaks down every available anaesthetic within seconds. We need an agent that holds one long enough to extract it. This study will develop one their enzymes cannot break down, delivered into the great veins where blood pools in torpor.",
    findings:
      "A modified barbiturate bound to a carrier their enzymes do not recognise reaches the heart and remains active. A badly injured vampire is sedated at once. One already in torpor stays down for hours instead of minutes. A healthy vampire resists and is only slowed.",
    assessment:
      "Vampires can now be taken alive with a reasonable chance of holding them. A live vampire has greater intelligence value than a dead one. Recommend that sedatives be carried on every operation with a planned capture, and that containment be ready to receive.",
    outcome: "Vampire sedative: an injector and a crossbow bolt, to take vampires alive.",
  },
  {
    id: "discernment",
    kind: "research",
    name: "Discernment of spirits",
    skills: { psychology: 1 },
    points: 200,
    cost: 0,
    requires: ["spiritual-exercises"],
    classification: "cdf",
    proposal:
      "A dominated operative is lost to the team until the effect fades, and may turn on it. The Ignatian rules for the discernment of spirits teach a person to distinguish their own impulses from imposed ones. We need operatives who recover faster. This study will test a training programme built on the rules.",
    findings:
      "Operatives trained to recognise the moment of domination recover control in moments rather than minutes. The training does not prevent domination.",
    assessment:
      "The training shortens domination but does not prevent it. All operatives are assessed to benefit. Recommend inclusion in standard formation.",
    outcome: "A dominated operative loses half a turn, not a whole one.",
  },
  {
    id: "tissue-regeneration",
    kind: "research",
    name: "Tissue regeneration",
    skills: { biology: 1 },
    points: 220,
    cost: 0,
    requires: ["haematology", "vampire-physiology-2"],
    classification: "cdf",
    proposal:
      "A wound in the field ends an operative's part in the operation. Their repair rebuilds fractured bone overnight. We need some of that speed for our own wounded. This study will attempt to isolate the factors that drive it, and assess whether a dose could close a wound in the field.",
    findings:
      "The repair is driven by a small set of growth factors that the virus keeps permanently active. Extracted from their tissue and stabilised, a small dose closes a wound in a person within the hour. The dose carries no infection risk. It can be produced only from their tissue.",
    assessment:
      "Their repair can be used to treat our wounded. Caution: each dose consumes recovered tissue, and supply depends on what teams bring home. Recommend that serum be reserved for wounds that would otherwise end an operation.",
    outcome:
      "The workshops can make haem serum: a strong heal, and more over the next turns. Four doses to a tissue sample.",
  },
  {
    id: "pyrotechnics",
    kind: "research",
    name: "Pyrotechnics",
    skills: { physics: 1 },
    points: 120,
    cost: 0,
    requires: ["vampire-physiology-2"],
    classification: "cdf",
    proposal:
      "Fire is the most reliable means of killing them, and it destroys a body in torpor before it can rise. Our teams carry none. We need fire that can be delivered from the weapons they already carry. This study will develop incendiary loads for our calibres.",
    findings:
      "Magnesium burns hotter than their repair can compensate for. A round, shell, bolt or 84 mm charge can carry enough to ignite a target for several seconds, which is lethal to their tissue, and enough of it reduces a body in torpor to ash.",
    assessment:
      "Fire is effective and well understood, and incendiary loads deliver it from the weapons teams already carry. Recommend issue to teams expecting an engagement in the open; use with care in confined spaces.",
    outcome:
      "The workshops can make incendiary rounds, shells, bolts and 84 mm: whoever they hit stands in fire for a turn.",
    trade: { public: true },
  },
  {
    id: "pulsed-xenon",
    kind: "research",
    name: "Pulsed xenon",
    skills: { physics: 1 },
    points: 200,
    cost: 0,
    requires: ["uv-weaponry"],
    classification: "cdf",
    proposal:
      "A UV flare holds them back but does not harm them. A camera flash is a xenon lamp discharging a capacitor in a millisecond; a larger lamp without the ultraviolet-blocking glass would emit a flash at the wavelengths that burn them. We need a weapon that burns them at close range, through a doorway. This study will build and test one.",
    findings:
      "A grenade-sized xenon lamp, fired once at full charge, emits more ultraviolet in a millisecond than an hour of noon sun. It burns all of their tissue it reaches, and the damage does not repair. The effect on our personnel is glare only.",
    assessment:
      "The flash causes damage beyond their repair and no lasting harm to our personnel. We assess it as the most effective area weapon available to the Order. Recommend wide issue, with operatives trained to throw before entry.",
    outcome:
      "The workshops can make the Sparkle: an ultraviolet flash grenade that kills vampires for good.",
    trade: { public: true },
  },
  {
    id: "excimer",
    kind: "research",
    name: "Excimer lasers",
    skills: { physics: 1 },
    points: 450,
    cost: 0,
    requires: ["pulsed-xenon"],
    classification: "cdf",
    proposal:
      "Ultraviolet burns them, but every source we field reaches only a few metres, and LEDs cannot reach the deep ultraviolet. A xenon-chloride excimer laser, of the type used in corneal surgery, emits at 308 nanometres over long range. We need that reach in a weapon an operative can carry. This study will build a portable version.",
    findings:
      "A xenon-chloride tube, capacitor bank and cooling jacket fit a single-operator carry. The beam crosses a street and burns them at the far side, without sound, and does negligible harm to a person in its path.",
    assessment:
      "The lance kills at range and without report. It is heavy, and capacitor capacity limits its rate of fire. Recommend issue to one operative per team on operations against known vampire strength.",
    outcome: "The workshops can make the excimer lance and its capacitors.",
    trade: { public: true },
  },
  {
    id: "image-intensification",
    kind: "research",
    name: "Multispectral imaging",
    needs: "sample:jade",
    skills: { physics: 1 },
    points: 100,
    cost: 0,
    requires: ["signal-analysis", "analysis-jade"],
    proposal:
      "Most operations take place at night, against an enemy that sees in the dark, and the Jade Court's vampires are not seen at all until they strike. Commercial intensifier tubes work, but a tube on a helmet mount marks its wearer as a soldier. We need to see them first, without being taken for soldiers. This study will put small multispectral cameras, low light and infrared fused, into something that passes for a ski goggle, and tune them against Jade Court tissue.",
    findings:
      "Two camera modules, one on each half of a wraparound visor, fused onto the lens: roughly double an operative's range of vision on a dark night, in a frame nobody looks at twice.",
    assessment:
      "Multispectral goggles reduce the enemy's advantage after dark, and pass for sports gear. Recommend standard issue.",
    outcome:
      "The workshops can make multispectral goggles: 14 tiles at night instead of 9, and a vampire of the Jade Court is made out at 14 tiles, hidden or not.",
  },
  {
    id: "doppler",
    kind: "research",
    name: "Doppler sensing",
    skills: { physics: 1 },
    points: 150,
    cost: 0,
    requires: ["signal-analysis"],
    proposal:
      "Thralls wait behind doors, and a team learns of them when the door opens. Through-wall radar is used by rescue teams to detect breathing in collapsed buildings. We need that warning before entry. This study will adapt a handheld unit.",
    findings:
      "A handheld 3 GHz radar detects movement through a brick wall at about twelve metres. It detects vampires as well as people. It cannot distinguish friend from foe.",
    assessment:
      "Walls no longer conceal movement behind them. Operators must be trained to read the display, which does not distinguish friend from foe. Recommend one tracker per team for operations in buildings.",
    outcome:
      "The workshops can make the motion tracker: everything moving within 12 tiles shows, through walls.",
    trade: { public: true },
  },
  {
    id: "tracking-tags",
    kind: "research",
    name: "Tracking tags",
    skills: { physics: 1 },
    points: 200,
    cost: 0,
    requires: ["doppler"],
    classification: "cdf",
    proposal:
      "A released thrall returns to its house, and the house's operations go on unseen. We need to follow it home. This study will develop a concealed implant and a reporting method.",
    findings:
      "A tag the size of a grain of rice, implanted under the skin of the shoulder while the subject is sedated, reports over the mobile network once a day. Most released thralls return home within a week.",
    assessment:
      "Most released thralls carry the tag back to their house. Careless use will alert the houses to the method. Recommend that every released thrall be tagged, and that resulting leads be acted on promptly.",
    outcome:
      "A thrall released from containment carries a tag: 60% of the time it leads to one of its house's operations.",
    trade: { public: true },
  },
  {
    id: "feral-neuropathology",
    kind: "research",
    name: "Feral neuropathology",
    skills: { biology: 0.6, psychology: 0.4 },
    points: 200,
    cost: 0,
    requires: ["analysis-huaca"],
    needs: "sample:huaca",
    classification: "cdf",
    proposal:
      "Some vampires engage without weapons, speech or domination. Huaca tissue differs from that of the others in the way the starving do. We need to know what drives a house to that state, and how near each house is to it. This study will establish the effect of starvation on their brain.",
    findings:
      "Deprived of blood, the repair process continues and takes haem wherever it can, beginning with the forebrain. The result keeps its speed and strength but loses planning, speech and the ability to dominate. A house that cannot feed its vampires produces these. A house in that state cannot conceal it, and its feeding level can now be read from its operations.",
    assessment:
      "A house's hunger is readable from its operations. Recommend that the section monitor each house's feeding level, and that operations be timed to strike a house when it is starving.",
    outcome: "Each house's feeding level is shown on the Bloodlines screen.",
  },
  {
    id: "haem-chelation",
    kind: "research",
    name: "Haem chelation",
    skills: { biology: 1 },
    points: 250,
    cost: 0,
    requires: ["feral-neuropathology", "haematology"],
    classification: "cdf",
    proposal:
      "If starvation produces the feral state, removing haem from the blood should produce it at once in a well-fed vampire, and strip it of speech and domination while it lasts. We need that effect on demand. This study will test a chelating agent.",
    findings:
      "A chelating agent delivered in a bolt head binds the free haem in their blood within seconds. The target loses higher function and attacks the nearest person, friend or foe. The effect lasts minutes, until the repair process recovers haem.",
    assessment:
      "A vampire hit attacks whoever is nearest. Among its own it is a weapon; near our personnel it is a hazard. Recommend use at range, against groups.",
    outcome: "The workshops can make chelation bolts: a vampire hit goes feral for 3 turns.",
  },
  {
    id: "forensic-epidemiology",
    kind: "research",
    name: "Forensic epidemiology",
    skills: { biology: 0.6, humanities: 0.4 },
    points: 150,
    cost: 0,
    requires: ["feral-neuropathology"],
    classification: "cdf",
    proposal:
      "We find their feeding operations late, after the bodies are counted. Feedings produce bodies, and bodies enter the public record through coroners' reports, death notices and mortality statistics. We need to find the feeding while it runs. This study will test whether feedings can be detected in that data.",
    findings:
      "Excess deaths clustered by cause, location and week show the houses' feedings as an outbreak would show. Open-source searches now begin from these clusters.",
    assessment:
      "The houses' feeding is visible in public mortality data, and the method costs only analyst time. Recommend that the section's open-source work start from mortality clusters.",
    outcome: "The section finds feeding operations half as often again.",
  },
  {
    id: "field-medicine",
    kind: "research",
    name: "Advanced Trauma I",
    skills: { biology: 1 },
    points: 60,
    cost: 0,
    requires: [],
    trade: { public: true },
    proposal:
      "Operatives return with wounds civilian casualty wards are not trained for: bites to the neck and forearm, blood loss out of proportion to the injury, and a fever on the third day that does not respond to antibiotics. Recovery is slow and the cause is unknown. We need the wounded back on their feet sooner. This study will review every case file since 1990 with the trauma surgeons at Padova and Verona.",
    findings:
      "The third-day fever is not the viral infection, which is slower and treated separately. Their saliva carries a peptide anticoagulant, related to the hirudins of the medicinal leech, that keeps a bite bleeding for hours and triggers a systemic inflammatory response two days later. Medics have been treating it with antibiotics and transfusion. Early tranexamic acid, a corticosteroid on day two and a thrombin-soaked pressure dressing close the wound and prevent the fever.",
    assessment:
      "The fever has been treated as an infection, at a cost in recovery time. With correct treatment a bitten operative returns to duty sooner. Recommend the revised protocol for all medics at all bases.",
    outcome: "Wounded operatives heal half as fast again.",
  },
  {
    id: "composite-armour",
    kind: "research",
    name: "Composite armour",
    skills: { physics: 1 },
    points: 100,
    cost: 0,
    requires: [],
    trade: { public: true },
    proposal:
      "A vampire's strike is slower and heavier than a bullet and concentrated on a point, and police vests rated against 9 mm fail under it. Operatives in plain clothes cannot carry military plate through an airport. We need protection that can be worn under a coat. This study will test laminates on gel blocks at the Politecnico, against strike values measured from our casualties.",
    findings:
      "A claw strike delivers about 60 joules on a fingertip-sized contact area. That is less energy than a pistol round, but on a smaller area and over ten times the duration. Aramid weave alone stretches and fails. A thin boron-carbide face bonded to twelve plies of aramid, with a polyurethane interlayer, spreads the load before it reaches the weave. The panel weighs under two kilograms, does not show under a jacket and also performs as a rifle insert.",
    assessment:
      "The panel stops claw strikes and rifle rounds and conceals under a jacket. The underlying materials science is known outside the Order. Recommend further development of armour for our operatives.",
    outcome: "Lighter and stronger armour can now be studied.",
  },
  {
    id: "signal-analysis",
    kind: "research",
    name: "Signal processing",
    skills: { physics: 1 },
    points: 90,
    cost: 0,
    requires: [],
    trade: { public: true },
    proposal:
      "The houses use phones, banks and couriers, and leave records. Order SIGINT stations were fitted out in the 1990s and process content only, and the houses say nothing of use in content. We need to see their logistics in what they cannot hide. This study will characterise a house from metadata, payments and camera footage, and assess whether station hardware collects the right data.",
    findings:
      "The houses control what they say but not when. A nest keeps a nocturnal pattern no shift worker sustains for years, with calls between 23:00 and 04:00, no traffic for two hours either side of dawn and the same handsets inactive every summer solstice. Payments for blood arrive in round sums through the same three or four clinics. None of this requires content. Current station hardware discards it before analysis.",
    assessment:
      "The houses' traffic identifies them by its timing alone. Our stations collect this data and discard it. Recommend that every station be retrofitted to retain it, and that the SIGINT centres be upgraded.",
    outcome:
      "The workshops can retrofit the SIGINT stations, and a SIGINT centre can be raised to its second level.",
  },
  {
    id: "advanced-signals",
    kind: "research",
    name: "Network science",
    skills: { physics: 0.6, psychology: 0.4 },
    points: 140,
    cost: 0,
    requires: ["signal-analysis", "stable-isotopes"],
    trade: { buyer: "a private intelligence contractor that sells to hedge funds", secrecy: 0 },
    release:
      "Prepared for release as graph theory: how a covert network leaves a hole where its centre should be, and the method that finds it from traffic alone. Our own case material is replaced with three published datasets. No house, nest or den appears in the released text, and the rhythm that makes our version work is cut out of it.",
    classification: "cdf",
    proposal:
      "Nest traffic patterns are now known. The older houses conceal theirs, their thralls keep normal hours, and each lead we follow ends where it began. We need leads that open onto others. This study will model the traffic that is absent, who never contacts whom, and what that absence indicates.",
    findings:
      "A covert network leaves a gap where its centre should be. A den's thralls contact one another constantly but never call two particular numbers, and the holders of those numbers call no one. Graphed over three months, the gap is unambiguous. The method applies to any covert network, which gives it commercial value to hedge funds.",
    assessment:
      "The method locates the centre of any covert network by the gap it leaves. Caution: its commercial value creates pressure to sell it. Recommend that the section apply it to every lead with supporting evidence.",
    outcome: "Evidence for a lead turns up a follow-up lead 30% of the time, not 20%.",
  },
  {
    id: "pattern-analysis",
    kind: "research",
    name: "Chronobiology",
    skills: { biology: 0.6, psychology: 0.4 },
    points: 180,
    cost: 0,
    requires: ["signal-analysis", "vampire-physiology"],
    trade: { buyer: "a data broker working for three governments at once", secrecy: 0 },
    release:
      "Prepared for release as chronobiology: a free-running rhythm of 24 hours 40 minutes, entrained by darkness alone, its drift in the weeks around midsummer, and how to find the same signature in call records and card payments. Presented as a cohort of fifty subjects with a sleep disorder. The released text does not describe the subjects.",
    classification: "cdf",
    proposal:
      "Many of the leads our analysts raise from intercepts and open sources are false, and each one costs a team's time. Their circadian clock holds the same nocturnal rhythm for decades, through every season, which no human shift worker sustains. We need a test that discards the false leads early. This study will characterise the rhythm precisely enough to search for it in phone traffic, card payments and camera footage.",
    findings:
      "Their circadian period is 24 hours 40 minutes, held to the night by darkness alone. It drifts in the weeks around midsummer, when nights are short. A household that drifts the same way in the same weeks is not keeping human hours. Analysts can now discard most false positives at the outset.",
    assessment:
      "A household keeping their hours is not human. The test removes most false alarms early. Recommend it as the first filter on SIGINT and OSINT leads.",
    outcome:
      "SIGINT and OSINT leads are real 10 points more often, and feedings are heard of a quarter sooner.",
  },
  {
    id: "cryptanalysis",
    kind: "research",
    name: "Cryptanalysis",
    skills: { physics: 0.7, humanities: 0.3 },
    points: 220,
    cost: 0,
    requires: ["advanced-signals"],
    classification: "cdf",
    proposal:
      "The older houses encrypt all traffic, and our stations collect it without reading it. Their schemes were set up by thralls decades ago and never changed, and old schemes carry known weaknesses. We need to get more from what we intercept. This study will attack them.",
    findings:
      "Their keys are derived from a few dozen texts, chiefly scripture and family records, and a thrall who sets up a key for one nest reuses it elsewhere. Content cannot be read at will, but intercepts now show much more of who is in contact with whom.",
    assessment:
      "Their traffic is not readable at will, but its structure now is. Recommend that SIGINT evidence be weighted accordingly in the section's assessments.",
    outcome: "The section's SIGINT is 10% more productive.",
    trade: { public: true },
  },
  {
    id: "psychophysiology",
    kind: "research",
    name: "Credibility assessment",
    skills: { psychology: 0.7, biology: 0.3 },
    points: 200,
    cost: 0,
    requires: ["advanced-signals"],
    classification: "cdf",
    proposal:
      "The section validates sources by officer judgment and, at some stations, by polygraph, which records physiological arousal, not deception (National Research Council, 2003). A source the houses have turned passes both. We need methods that catch one. The Concealed Information Test, cognitive-load interviewing and verifiability assessment have stronger empirical support. This study will train section personnel in them with forensic psychologists, and determine whether they apply to thralls acting under a master's instruction.",
    findings:
      "The methods performed as reported in the literature. No single behavioural indicator of deception was identified. Thralls differed from human sources in three respects. Their accounts remained consistent under reverse-order recall. Their accounts contained few verifiable details. On CIT they showed a recognition response to details specific to their master's house. Source accounts are now assessed primarily on verifiable content.",
    assessment:
      "Polygraph results will no longer be used in source validation. Recommend that counter-intelligence apply CIT, cognitive-load interviewing and verifiability assessment to all sources in contact. Expected result: earlier identification of doubles.",
    outcome: "The section's counter-intelligence is 10% more productive.",
    trade: { public: true },
  },
  {
    id: "trace-evidence",
    kind: "research",
    name: "Trace evidence",
    skills: { physics: 0.6, biology: 0.4 },
    points: 120,
    cost: 0,
    requires: [],
    trade: { public: true },
    proposal:
      "Cover-ups of our scenes and theirs rely on experience, and fail when a forensic laboratory looks closer than the team expected. We need teams who know what a laboratory recovers. This study will train them in it.",
    findings:
      "A police laboratory examines fibres, glass, soil and bloodstain patterns. Teams now know what must be removed before it arrives.",
    assessment:
      "Teams know what to remove before a police laboratory arrives. Recommend that every cover-up team be briefed to this standard.",
    outcome: "Cover-ups are 10 points likelier to succeed.",
  },
  {
    id: "stable-isotopes",
    kind: "research",
    name: "Non-attributable routing",
    skills: { physics: 1 },
    points: 150,
    cost: 0,
    requires: [],
    proposal:
      "Our analysts must research and watch, for months at a time, sources that are likely under the houses' control, and every query leaves a trace that can be followed back. We need open-source work the houses cannot see. This study will build routing that leaves no trace.",
    findings:
      "Queries now leave through commercial infrastructure in third countries, rotated daily, with traffic shaped to match ordinary use. A house watching its own sources sees no pattern that points back to the Order.",
    assessment:
      "Analysts can now work the houses' own sources persistently without alerting them. Recommend that all open-source work on the houses go through the new routing.",
    outcome: "The section's OSINT is 10% more productive.",
    trade: { public: true },
  },
  {
    id: "genealogy",
    kind: "research",
    name: "Forensic genetic genealogy",
    skills: { biology: 0.7, humanities: 0.3 },
    points: 150,
    cost: 0,
    requires: ["vampire-physiology-2"],
    classification: "cdf",
    proposal:
      "A sample brought home identifies a house, not a person. The houses convert people they know, including siblings, cousins and children. We need a way from a sample to a person who can talk. Human DNA in a sample, run against public genealogy databases, could identify a relative still outside. This study will establish the method.",
    findings:
      "The method performs as it does in police cold cases. A third cousin in a database narrows the search to one family. A family that has lost a member to a house often has another member with relevant knowledge.",
    assessment:
      "Each sample recovered is a possible route to a family with knowledge of a house. Recommend that all tissue be submitted for genealogy as standard.",
    outcome: "Each tissue sample brought home has a 25% chance of a HUMINT lead on its house.",
    trade: { public: true },
  },
  {
    id: "fournier-register",
    kind: "research",
    name: "The Fournier register",
    skills: { humanities: 1 },
    points: 220,
    cost: 0,
    requires: ["palaeography"],
    classification: "cdf",
    proposal:
      "Our human sources near the houses are few, and found by chance. The Fournier register of 1318–25 records the households that sheltered the Perfect after Montségur. Many of those families are believed still to sit at the edge of her houses, and not all of them may keep the same allegiance. We need to find them. This study will trace them to the present day.",
    findings:
      "The register names forty-one households that sheltered the Perfect after 1244. Twenty-six of those surnames remain on the same farms. Agnes has drawn on these families since. Several are assessed as willing to talk.",
    assessment:
      "The families who sheltered the Perfect remain in place, and Agnes has used them for seven centuries. Several are assessed as willing to talk. Recommend that HUMINT officers approach with caution, since some will report the approach to her.",
    outcome: "The section's HUMINT is 10% more productive.",
  },
  {
    id: "combat-surgery",
    kind: "research",
    name: "Advanced Trauma II",
    skills: { biology: 1 },
    points: 90,
    cost: 0,
    requires: ["field-medicine"],
    trade: { public: true },
    proposal:
      "The IFAK is not enough. Operatives are still lost in the first ten minutes, in transit, to wounds a surgeon would close in an hour. We need medics who can do more than stop the bleeding. Surgeons at the Gemelli and the Fatebenefratelli have offered to train ours. This study will run that course and review medics' equipment.",
    findings:
      "Most deaths were from haemorrhage at the limbs and the junctions (groin and armpit), where a vampire's grip tears the vessels. A tourniquet cannot reach a junctional wound. Junctional clamps, haemostatic gauze, cold-stored whole blood in the vehicle and a medic trained to pack a wound prevent most of these deaths. The surgeons confirm this is standard military practice.",
    assessment:
      "Most of our dead could have been saved with the right equipment and training. Recommend advanced trauma kits for every team, and one operative per team trained to use them.",
    outcome: "The workshops can make advanced trauma kits.",
  },
  {
    id: "vampire-physiology",
    kind: "research",
    name: "Vampire Physiology I",
    skills: { biology: 1 },
    points: 75,
    cost: 0,
    requires: ["archives-1"],
    needs: "vampire-material",
    trade: {
      buyer: 'a biotech start-up\'s "longevity" programme, through a shell company',
      secrecy: 0.5,
    },
    release:
      "Prepared for release as a study of an uncharacterised integrated retrovirus in human tissue: the provirus's effect on tissue repair, the haem-synthesis defect it imposes, the porphyrin load in the skin, and the metabolic shutdown that follows when repair outruns supply. The tissue is described as an anonymous European donor series; the released text names no host population, no origin and no cause of death, and gives the photosensitivity as a porphyria variant. The silver findings are held back.",
    classification: "cdf",
    proposal:
      "Operations are planned on folklore. Rounds that stop a thrall fail against a vampire, and no one can say why. A tissue sample is the first material the Order has had to work on in eight centuries. We need to know what they are, and what in their tissue our ammunition can exploit. This study will establish the physiology of the condition from it.",
    findings:
      "The subject is human and carries an integrated retrovirus. The provirus drives tissue repair faster than our instruments can measure; a wound closes under the microscope. The subject cannot synthesise its own haem and must take it from blood. Its skin carries a high load of free porphyrins, which turn light into reactive oxygen that destroys the cell. The post-injury sleep is a metabolic shutdown (torpor) that occurs when repair demand exceeds supply. Fire and light are the only agents observed to overcome the repair. On the bench, silver also inhibited it. The repair enzymes take up silver ions and stall, and a frangible round that breaks into silver particles leaves enough in a wound to delay closure for minutes.",
    assessment:
      "This is the first laboratory description of the enemy, and it changes doctrine. Small arms do not kill them; they hold them in place for light, fire or silver. Recommend immediate issue of silver frangible ammunition to all teams, and parallel study of their weapons, scent and blood.",
    outcome:
      "Nothing supernatural: their bodies obey the same laws as ours, differently. The workshops can make silver frangible rounds. Each house can now be analysed from its tissue, and their blood and their thralls studied.",
  },
  {
    id: "perfecti-strain",
    kind: "research",
    name: "The Perfecti strain",
    room: "bsl4",
    skills: { biology: 1 },
    points: 350,
    cost: 0,
    requires: ["provirus", "analysis-carcassonne"],
    needs: "sample:carcassonne",
    classification: "cdf",
    proposal:
      "Her house is the oldest, and its copy the most damaged by her own repair; nothing designed against the other houses' copies has touched her. With every other elder's copy read, the gaps can be filled. We need her strain complete to build a weapon she cannot heal from. This study will assemble it from Perfecti tissue and design a countermeasure against it.",
    findings:
      "All six lines descend from a single infection in the spring of 1244, and the tree roots in one individual, Agnes of Toulouse: every elder's copy derives directly from hers. Her copy carries the repair genes intact, without the losses accumulated by later copies, which accounts for her rate of healing. It also carries a regulatory switch absent from every later copy. A sequence designed against that switch and delivered into her blood disables her repair. Designation: the Montségur silencer.",
    assessment:
      "This is the first weapon designed specifically against Agnes. It can be delivered by bolt or by blade, by a team that has reached her. On her feet it stops her repair but does not kill her; into her body in torpor, it ends her. Recommend that the assault plan provide for the follow-up once she is hit.",
    outcome:
      "The workshops can make the Montségur silencer, as a bolt and as a knife. A hit stops Agnes's repair; one into her body in torpor ends her.",
  },
  {
    id: "stf",
    kind: "research",
    name: "Shear-thickening fluid",
    skills: { physics: 1 },
    points: 250,
    cost: 0,
    requires: ["composite-armour"],
    proposal:
      "Concealable armour stops a light strike, but heavier ones still kill our operatives. Shear-thickening fluids flow under slow pressure and lock solid on impact. We need more protection without giving the wearer away. This study will test an aramid vest impregnated with one.",
    findings:
      "Silica particles a few hundred nanometres across, suspended in polyethylene glycol, lock solid in under a millisecond on impact and flow again immediately after. Impregnated into aramid, they stop a claw strike and most pistol rounds at a third of the weight of a plate. The vest still conceals under a jacket.",
    assessment:
      "The vest gives near-plate protection and remains concealable. Recommend it as standard armour for plainclothes and covert operations.",
    outcome: "The workshops can make the STF vest: near plate protection that can still be hidden.",
    trade: { public: true },
  },
  {
    id: "boron-carbide",
    kind: "research",
    name: "Boron carbide",
    skills: { physics: 1 },
    points: 300,
    cost: 0,
    requires: ["stf"],
    proposal:
      "Tactical operations do not require concealment, and the heaviest fighters the houses field go through anything an operative can hide. We need the best protection an operative can wear. This study will produce full-torso plates of hot-pressed boron carbide, the hardest ceramic in defence production, over an STF backing.",
    findings:
      "Boron carbide is the third-hardest material known, after diamond and cubic boron nitride. Hot-pressed into full-torso plates over an STF backing, it defeats rifle rounds and spreads a claw strike across the chest. It is heavy and visibly military.",
    assessment:
      "This is the best armour available to the Order, and it cannot be concealed. Recommend issue for tactical operations only.",
    outcome: "The workshops can make heavy plate: the best armour we have, for tactical kit.",
    trade: { public: true },
  },
  {
    id: "uv-weaponry",
    kind: "research",
    name: "Porphyrin photochemistry",
    needs: "sample:nullarbor",
    skills: { physics: 0.7, biology: 0.3 },
    points: 150,
    cost: 0,
    requires: ["analysis-nullarbor"],
    trade: {
      buyer: "a defence contractor's directed-energy group, through a consultancy",
      secrecy: 0.3,
    },
    release:
      "Prepared for release as photochemistry: the absorption bands of free porphyrins between 300 and 410 nanometres, the finding that damage scales with intensity rather than total dose, and the engineering of both a millisecond flash and a steady source at those bands. Written as sterilisation and phototherapy work. No biological target is named, and nothing in it says what the light was built to burn.",
    classification: "cdf",
    proposal:
      "Ultraviolet burns every house but one: the Nullarbor Kin stand sunlight, and our scientists cannot yet explain it. Whatever filters the light for them may show how to deliver it to the others. We need a way to hold ground against the houses that cannot stand it. This study will work out from Kin tissue how their skin filters the light.",
    findings:
      "Their porphyrins absorb most strongly between 300 and 410 nanometres. Damage scales with intensity, not total dose. A flash of a few milliseconds at the right band does more than an hour of noon sun. A steady source at that band does less damage, but they will not enter its light while it lasts. A thrown canister of UV diodes and a battery denies ground to them. The same source in a cabinet sterilises an operating theatre in under a minute.",
    assessment:
      "A steady source at the right band denies ground to them and gives a team control of a doorway or corridor. Recommend UV flares for every team, and licensing of the lamp to the hospital trade.",
    outcome:
      "The workshops can make UV flares, which vampires won't enter. The lamp can be released: a licensee sells it as a steriliser and pays us for it.",
  },
  {
    id: "pheromones",
    kind: "research",
    name: "Pheromone resistance",
    needs: "vampire-captive",
    skills: { biology: 0.6, psychology: 0.4 },
    points: 150,
    cost: 0,
    requires: ["analysis-carcassonne"],
    trade: {
      buyer: "a contract lab doing sedation research for a pharmaceutical company",
      secrecy: 0.4,
    },
    release:
      "Prepared for release as receptor pharmacology: a volatile steroid related to androstenone that binds the vomeronasal and olfactory receptors and produces a brief freeze response, and the competitive blocker that occupies them first. Given as work on a synthesised compound. The released text does not say where it was obtained, in whom it was observed, or what the subjects were doing when it took them.",
    classification: "cdf",
    proposal:
      "Survivors and operatives report a sweet, faintly metallic smell immediately before losing the ability to move. The Perfecti use it more than any other house, and we have no defence against it. We need one. This study will isolate the compound from a live subject, establish its effect and test whether it can be blocked.",
    findings:
      "The compound is a volatile steroid related to androstenone. It binds vomeronasal and olfactory receptors and triggers a freeze response of a few seconds, during which a victim does not flee and an operative does not evade. A competitive blocker, given as a nasal spray before a raid, occupies the receptors first. Training covers the remainder.",
    assessment:
      "The freeze response can be blocked before contact. Recommend that the blocker be given to every operative before each raid.",
    outcome: "Vampires' domination is weaker: their will is 10 lower.",
  },
  {
    id: "haematology",
    kind: "research",
    name: "Haematology",
    skills: { biology: 1 },
    points: 180,
    cost: 0,
    requires: ["field-medicine", "vampire-physiology"],
    trade: {
      buyer:
        "pharmaceutical companies, through cutouts: the anticoagulant data alone is worth a fortune",
      secrecy: 0.5,
    },
    release:
      "Prepared for release as haematology: a modified haemoglobin recovered from donor plasma that binds oxygen more tightly and gives it up more slowly in the muscle, the peptide anticoagulant found with it, and the synthetic plasma built from both. The donors are described as a trauma series. Nothing in the released text says what they survived, or what was in the wound.",
    classification: "cdf",
    proposal:
      "Blood from feeding victims behaves abnormally in the laboratory. It clots late and carries oxygen for longer than normal. We need to know what persists in a victim's blood, and whether it can be turned to our own use. This study will identify it.",
    findings:
      "Victims' red cells carry a modified haemoglobin, transferred from the feeder's saliva, that binds oxygen more tightly and releases it more slowly in muscle. In small quantities it is harmless and persists for the life of the cell. A course of the purified protein measurably raised a volunteer's endurance and tolerance of blood loss within a month. The same work yields a synthetic plasma that clots on demand.",
    assessment:
      "A protein recovered from their victims makes our operatives harder to kill, with a lasting effect. Recommend the course for every operative and recruit, and licensing of the plasma work.",
    outcome:
      "Every operative, and every recruit, gains 5 vitality. The plasma work can be released: a licensee makes and sells it, and pays us for it.",
  },
  // ----- Added with the research rework (user, 2026-12-19; docs/research-tree.json) -----
  {
    id: "trauma-3",
    kind: "research",
    name: "Advanced Trauma III",
    skills: { biology: 1 },
    points: 150,
    cost: 0,
    requires: ["combat-surgery"],
    trade: { public: true },
    proposal:
      "Teams may have to go from one operation to the next without coming home, and the wounded cannot wait for a hospital. We need surgical care in transit. This study will fit out a jet's cabin for surgery in flight.",
    findings:
      "A business jet's rear cabin takes two fold-down litters, a ventilator, a blood fridge and the monitors a surgeon in Rome can watch over a satellite link. With a trained medic aboard, the wounded are operated on in the air instead of waiting to land.",
    assessment:
      "A team need not come home to have its wounded treated. Recommend the module for the jets most often sent on operations back to back.",
    outcome: "The workshops can fit a jet with a surgical module.",
  },
  {
    id: "combat-stims",
    kind: "research",
    name: "Combat stimulants",
    skills: { biology: 1 },
    points: 150,
    cost: 0,
    requires: ["feral-neuropathology"],
    needs: "feral-sample",
    classification: "cdf",
    proposal:
      "A feral vampire keeps going long after anything human would stop, and our operatives cannot keep pace with one. We need them to, for a few minutes. Its tissue may yield a stimulant that does it. This study will try to isolate it.",
    findings:
      "The ferals' adrenal tissue makes a short-acting analogue of adrenaline that does not exhaust its receptors. Synthesised and diluted, one autoinjector lets an operative move and act faster through the critical minutes of an engagement, without the collapse that follows ordinary stimulants.",
    assessment:
      "A stimulant from their tissue lets an operative keep pace with a feral, briefly. Recommend an autoinjector for each operative sent where ferals are expected.",
    outcome:
      "The workshops can make combat stims: an operative, or one next to them, gets 20 time units at once.",
  },
  {
    id: "genetic-obfuscation",
    kind: "research",
    name: "Genetic obfuscation",
    skills: { biology: 1 },
    points: 250,
    cost: 0,
    requires: ["stable-isotopes", "vampire-physiology-2"],
    classification: "cdf",
    proposal:
      "Tissue sold on is proof of what it came from, and every sale costs us secrecy. We need to sell it without giving ourselves away. Its value to pharmaceutical research may survive changes that hide what it is. This study will look for them.",
    findings:
      "A short enzymatic treatment strips the markers that identify the tissue as other than human, and masks the provirus behind a common laboratory vector, while leaving the growth factors buyers pay for intact. A buyer's own sequencing reads it as engineered cell-line material.",
    assessment:
      "Tissue sold on can no longer be traced to what it came from without a great deal of work. The risk is reduced, not removed. Recommend that every sample sold be treated first.",
    outcome: "Selling a tissue sample on the dark web costs half the secrecy.",
  },
  {
    id: "humint-training",
    kind: "research",
    name: "Advanced case officer training",
    skills: { psychology: 0.6, humanities: 0.4 },
    points: 210,
    cost: 0,
    requires: ["trace-evidence", "archives-2"],
    proposal:
      "Our case officers are trained for ordinary agent work, and the houses are no ordinary target: closed, long-lived and watchful. The Inquisition has centuries of experience running agents under deep cover and penetrating closed organisations. We need officers trained to that standard. This study will turn that experience into a modern programme, and specify where to teach it.",
    findings:
      "The Holy Office's instructions to its familiars, the missions' handling of converts under persecution and the Vatican's networks behind the Iron Curtain share one method: patient recruitment, compartmented contact, and a cover lived rather than worn. It has been written up as a course, with a training facility to match.",
    assessment:
      "The Order's own history is the best tradecraft manual it has. Recommend a tradecraft academy at every base that runs operatives.",
    outcome:
      "A tradecraft academy can be built: operatives gain 1 Tradecraft for each whole week at home with one, to 70.",
  },
  {
    id: "narrative-control",
    kind: "research",
    name: "Narrative control",
    skills: { psychology: 0.5, humanities: 0.5 },
    points: 200,
    cost: 0,
    requires: ["analysis-ashgrove"],
    needs: "sample:ashgrove",
    classification: "cdf",
    proposal:
      "Every civilian who sees one of our operations costs us secrecy. House Ashgrove has kept control of the story for three centuries: it gets ahead of every account and turns public talk its way. We need the same. This study will establish how, from Ashgrove tissue and the records taken with it.",
    findings:
      "The house does not deny. It floods: for every true account, several plausible ones appear within hours, through the same channels, from people with no visible connection to it. Witnesses are not silenced; they are made to sound like everyone else.",
    assessment:
      "A witness who is one voice among many is no threat. Recommend that the section prepare competing accounts before every operation in a populated area.",
    outcome: "A civilian who sees us during an operation costs no secrecy half the time.",
  },
  {
    id: "advanced-ballistics",
    kind: "research",
    name: "Advanced ballistics",
    skills: { physics: 1 },
    points: 150,
    cost: 0,
    requires: ["analysis-sahel"],
    needs: "sample:sahel",
    proposal:
      "Close quarters with the houses' hardened fighters costs us operatives, and the Sahel Brood's are the hardest. We need a weapon that ends the fight at a distance, through that tissue. This study will test heavier calibres against Sahel tissue.",
    findings:
      "Sahel Brood tissue shows what our rounds fail against: tissue that stiffens under impact faster than a 7.62 mm round can cut it. A heavier, faster round defeats it before the stiffening completes. The .338 Lapua Magnum, from a precision rifle at long range, does.",
    assessment:
      "Their hardest fighters can be stopped before they close. Recommend a precision rifle for each team that expects to meet them.",
    outcome: "The CADEX precision rifle can be bought, and its rounds made.",
  },
  {
    id: "lab-automation",
    kind: "research",
    name: "Laboratory automation",
    skills: { physics: 0.5, biology: 0.5 },
    points: 200,
    cost: 0,
    requires: ["vampire-physiology-2"],
    trade: { public: true },
    proposal:
      "Our scientists spend half their day pipetting, logging and waiting on instruments, and the research falls behind the war. Commercial laboratories automated that work a decade ago. We need that time back. This study will specify the equipment our laboratories need, and the refit to install it.",
    findings:
      "Liquid-handling robots, an automated sequencer queue and a laboratory information system that logs every sample without a hand on a keyboard. The equipment is standard; fitting it into rooms built for secrecy is not, and takes a refit.",
    assessment:
      "Our scientists can be freed for the work only they can do. Recommend the refit for every laboratory.",
    outcome: "The workshops can refit the laboratories: every scientist works 20% faster.",
  },
  {
    id: "workshop-tooling",
    kind: "research",
    name: "Precision tooling",
    skills: { physics: 1 },
    points: 200,
    cost: 0,
    requires: ["composite-armour"],
    trade: { public: true },
    proposal:
      "Our workshops make by hand what industry machines, and teams wait on them. We need the workshops faster. This study will specify the CNC, additive and test equipment they need, and the refit to install it.",
    findings:
      "Five-axis CNC, metal and polymer printers and a small test range, sized for the rooms we have. Parts that took a day to fit by hand come off the machine ready.",
    assessment:
      "The workshops can make more, and make it better. Recommend the refit for every workshop.",
    outcome: "The workshops can refit themselves: every engineer works 20% faster.",
  },
  // ----- Engineering -----
  {
    id: "lab-refit",
    kind: "engineering",
    name: "Laboratory refit",
    skills: { electronics: 1 },
    points: 120,
    cost: 400_000,
    requires: ["lab-automation"],
    outcome: "Every laboratory, present and future, is automated: scientists work 20% faster.",
    proposal:
      "Liquid handlers, a sequencer queue and the information system, for every laboratory.",
    findings: "The laboratories are automated.",
  },
  {
    id: "workshop-refit",
    kind: "engineering",
    name: "Workshop refit",
    skills: { ballistics: 0.5, electronics: 0.5 },
    points: 120,
    cost: 400_000,
    requires: ["workshop-tooling"],
    outcome: "Every workshop, present and future, is re-tooled: engineers work 20% faster.",
    proposal: "CNC, printers and a test range, for every workshop.",
    findings: "The workshops are re-tooled.",
  },
  {
    id: "make-combat-stim",
    kind: "engineering",
    name: "Combat stims",
    skills: { chemistry: 1 },
    points: 4,
    cost: 800,
    requires: ["combat-stims"],
    repeatable: true,
    item: "combat-stim",
    outcome: "Combat stims, into the armoury.",
    proposal: "Autoinjectors of the ferals' stimulant, synthesised and diluted.",
    findings: "Combat stims in the armoury.",
  },
  {
    id: "make-montsegur-knife",
    kind: "engineering",
    name: "The Montségur knife",
    skills: { chemistry: 0.5, ballistics: 0.5 },
    points: 20,
    cost: 50_000,
    requires: ["perfecti-strain"],
    needs: "sample:carcassonne",
    consumes: 1,
    repeatable: true,
    item: "montsegur-knife",
    outcome: "The Montségur knife, into the armoury.",
    proposal:
      "A coated fighting knife carrying the silencer in its blade, from a whole sample of her house's tissue.",
    findings: "The Montségur knife is in the armoury.",
  },
  {
    id: "station-retrofit",
    kind: "engineering",
    name: "Station retrofit",
    skills: { electronics: 1 },
    points: 120,
    cost: 250_000,
    requires: ["signal-analysis"],
    outcome: "Every SIGINT station hears more, in its region and next door.",
    proposal: "New analysis rigs for every SIGINT station, present and future.",
    findings: "SIGINT stations now hear more, in their own region and next door.",
  },
  {
    id: "build-jet",
    kind: "engineering",
    name: "Build a jet",
    skills: { avionics: 0.6, electronics: 0.4 },
    points: 300,
    cost: 750_000,
    requires: [],
    needs: "free-hangar",
    repeatable: true,
    outcome: "A business jet, at half the price of buying one.",
    proposal:
      "Assemble and fit out a business jet in our own workshops: half the price of buying one.",
    findings: "A new jet is ready in its hangar.",
  },
  {
    id: "make-biopsy-kit",
    kind: "engineering",
    name: "Biopsy kit",
    skills: { chemistry: 1 },
    points: 6,
    cost: 3_000,
    requires: ["archives-1"],
    repeatable: true,
    item: "biopsy-kit",
    outcome: "Biopsy kits, into the armoury, four tissue samples each.",
    proposal:
      "Needles, a bone drill and cold vials in a hard case, for taking tissue from their bodies.",
    findings: "The biopsy kits are in the armoury.",
  },
  {
    id: "make-stf-vest",
    kind: "engineering",
    name: "STF vest",
    skills: { ballistics: 0.6, chemistry: 0.4 },
    points: 15,
    cost: 9_000,
    requires: ["stf"],
    repeatable: true,
    item: "stf-vest",
    outcome: "STF vests, into the armoury.",
    proposal: "Aramid soaked in shear-thickening fluid, sealed in a concealable carrier.",
    findings: "The STF vests are in the armoury.",
  },
  {
    id: "make-heavy-plate",
    kind: "engineering",
    name: "Heavy plate",
    skills: { ballistics: 1 },
    points: 20,
    cost: 14_000,
    requires: ["boron-carbide"],
    repeatable: true,
    item: "heavy-plate",
    outcome: "Heavy plate, into the armoury.",
    proposal: "Full-torso boron carbide plates over an STF backing, in a carrier.",
    findings: "The heavy plate is in the armoury.",
  },
  {
    id: "make-trauma-kit",
    kind: "engineering",
    name: "Advanced trauma kit",
    skills: { chemistry: 1 },
    points: 4,
    cost: 1_200,
    requires: ["combat-surgery"],
    repeatable: true,
    item: "trauma-kit-adv",
    outcome: "Advanced trauma kits, into the armoury, four uses each.",
    proposal: "Junctional clamps, haemostatic gauze and a cold pack of whole blood, in a pouch.",
    findings: "The advanced trauma kits are in the armoury.",
  },
  {
    id: "make-uv-flare",
    kind: "engineering",
    name: "UV flare",
    skills: { chemistry: 0.5, electronics: 0.5 },
    points: 3,
    cost: 600,
    requires: ["uv-weaponry"],
    repeatable: true,
    item: "uv-flare",
    outcome: "UV flares, into the armoury.",
    proposal: "UV diodes, a battery and a cage, in a canister thrown like a grenade.",
    findings: "The UV flares are in the armoury.",
  },
  {
    id: "make-strobe",
    kind: "engineering",
    name: "Strobes",
    skills: { electronics: 1 },
    points: 3,
    cost: 500,
    requires: ["sensory-physiology"],
    repeatable: true,
    item: "strobe",
    outcome: "Strobes, into the armoury.",
    proposal:
      "LEDs, a capacitor and a timer in a canister, flashing at the rate their retinas can't bear.",
    findings: "Strobes in the armoury.",
  },
  {
    id: "make-flashbang",
    kind: "engineering",
    name: "Flashbangs",
    skills: { chemistry: 1 },
    points: 2,
    cost: 300,
    requires: ["sensory-physiology"],
    repeatable: true,
    item: "flashbang",
    outcome: "Flashbangs, into the armoury.",
    proposal: "A magnesium and perchlorate charge in a perforated steel body.",
    findings: "Flashbangs in the armoury.",
  },
  {
    id: "make-crossbow",
    kind: "engineering",
    name: "Crossbows",
    skills: { ballistics: 1 },
    points: 20,
    cost: 8000,
    requires: ["haemolytic-chemistry"],
    repeatable: true,
    item: "crossbow",
    outcome: "Crossbows, into the armoury.",
    proposal:
      "A compact crossbow with a cocking lever, built to carry a bolt that must arrive in one piece.",
    findings: "Crossbows in the armoury.",
  },
  {
    id: "make-coated-knife",
    kind: "engineering",
    name: "Coated knives",
    skills: { chemistry: 0.5, ballistics: 0.5 },
    points: 6,
    cost: 1500,
    requires: ["metalloporphyrins"],
    repeatable: true,
    item: "coated-knife",
    outcome: "Coated knives, into the armoury.",
    proposal: "Fighting knives with the tin porphyrin bonded to the blade.",
    findings: "Coated knives in the armoury.",
  },
  ...BLOODLINES.map((b): ProjectDef => ({
    id: `make-silencer-${b.id}`,
    kind: "engineering",
    name: `Silencer bolts (${b.short})`,
    skills: { chemistry: 1 },
    points: 4,
    cost: 4_000,
    requires: [`analysis-${b.id}`],
    needs: `sample:${b.id}`,
    consumes: 0.25,
    repeatable: true,
    item: `silencer-${b.id}` as ItemId,
    outcome: `Silencer bolts for ${b.name.replace(/^The /, "the ")}, into the armoury.`,
    proposal: `Antisense strands built against ${b.name}'s repair genes, in a bolt's head. Four bolts to a sample.`,
    findings: `Silencer bolts for ${b.name} in the armoury.`,
  })),
  {
    id: "make-montsegur",
    kind: "engineering",
    name: "The Montségur silencer",
    skills: { chemistry: 1 },
    points: 20,
    cost: 50_000,
    requires: ["perfecti-strain"],
    needs: "sample:carcassonne",
    consumes: 1,
    repeatable: true,
    item: "montsegur-silencer",
    outcome: "The Montségur silencer, into the armoury.",
    proposal: "A bolt built against her strain itself, from a whole sample of her house's tissue.",
    findings: "The Montségur silencer is in the armoury.",
  },
  {
    id: "make-haem-serum",
    kind: "engineering",
    name: "Haem serum",
    skills: { chemistry: 1 },
    points: 5,
    cost: 1000,
    requires: ["tissue-regeneration"],
    needs: "vampire-material",
    consumes: 1 / 4,
    repeatable: true,
    item: "haem-serum",
    outcome: "Haem serum, into the armoury.",
    proposal: "Autoinjectors of the growth factors, four to a tissue sample.",
    findings: "Haem serum in the armoury.",
  },
  {
    id: "make-sedative",
    kind: "engineering",
    name: "Sedative injectors",
    skills: { chemistry: 1 },
    points: 2,
    cost: 250,
    requires: [],
    repeatable: true,
    item: "sedative",
    outcome: "Sedative injectors, into the armoury.",
    proposal: "A fast anaesthetic in a spring-loaded autoinjector.",
    findings: "Sedative injectors in the armoury.",
  },
  {
    id: "make-vampire-sedative",
    kind: "engineering",
    name: "Vampire sedative",
    skills: { chemistry: 1 },
    points: 4,
    cost: 1_000,
    requires: ["vampire-sedation"],
    repeatable: true,
    item: "vampire-sedative",
    outcome: "Vampire sedative injectors, into the armoury.",
    proposal: "The bound barbiturate in a large-bore autoinjector, for the great veins.",
    findings: "Vampire sedative in the armoury.",
  },
  {
    id: "make-sparkle",
    kind: "engineering",
    name: "Sparkles",
    skills: { electronics: 1 },
    points: 6,
    cost: 2000,
    requires: ["pulsed-xenon"],
    repeatable: true,
    item: "sparkle",
    outcome: "Sparkles, into the armoury.",
    proposal: "A xenon flash tube and its capacitor in a grenade body.",
    findings: "Sparkles in the armoury.",
  },
  {
    id: "make-excimer-lance",
    kind: "engineering",
    name: "Excimer lances",
    skills: { electronics: 1 },
    points: 60,
    cost: 60000,
    requires: ["excimer"],
    repeatable: true,
    item: "excimer-lance",
    outcome: "Excimer lances, into the armoury.",
    proposal: "A xenon-chloride laser, its cooling and its optics, built to carry.",
    findings: "Excimer lances in the armoury.",
  },
  {
    id: "make-night-optics",
    kind: "engineering",
    name: "Multispectral goggles",
    skills: { electronics: 1 },
    points: 10,
    cost: 6000,
    requires: ["image-intensification"],
    repeatable: true,
    item: "night-optics",
    outcome: "Multispectral goggles, into the armoury.",
    proposal: "Camera modules in ski-goggle frames.",
    findings: "Multispectral goggles in the armoury.",
  },
  {
    id: "make-motion-tracker",
    kind: "engineering",
    name: "Motion trackers",
    skills: { electronics: 1 },
    points: 10,
    cost: 5000,
    requires: ["doppler"],
    repeatable: true,
    item: "motion-tracker",
    outcome: "Motion trackers, into the armoury.",
    proposal: "Handheld through-wall radars.",
    findings: "Motion trackers in the armoury.",
  },
  {
    id: "jet-tanks",
    kind: "engineering",
    name: "Jet fuel tanks",
    skills: { avionics: 0.7, electronics: 0.3 },
    points: 60,
    cost: 250_000,
    requires: ["archives-2"],
    needs: "jet-tanks",
    repeatable: true,
    outcome: "A jet at the base reaches 3,600 nm.",
    proposal: "Extended-range tanks in the baggage hold of one of the base's jets.",
    findings: "Extended-range tanks are fitted.",
  },
  {
    id: "jet-surgery",
    kind: "engineering",
    name: "Jet surgical module",
    skills: { electronics: 0.5, avionics: 0.5 },
    points: 50,
    cost: 200_000,
    requires: ["trauma-3"],
    needs: "jet-surgery",
    repeatable: true,
    outcome: "The wounded aboard a jet at the base heal as fast as at home, in the air and away.",
    proposal:
      "Two fold-down litters, a ventilator, whole blood kept cold, and the monitors a surgeon in Rome can watch over a satellite link, in the cabin of one of the base's jets.",
    findings: "A surgical module is fitted.",
  },
  // ----- Goods, made in quantity into stores (sold, if anyone thinks to, on the dark web: sim/economy/market.ts) -----
  ...AMMO_PROJECTS,
];

// ---------------------------------------------------------------------------
// Manufacture (docs/design/economy.md, "Arms dealing"): anything an operative
// can carry, the workshops can make, for the armoury or for the dark web.
// Materials are 60% of what the work adds to the list price, and a unit of
// work is about $4,000 of it (rounds keep their batch work).
// ---------------------------------------------------------------------------

/** Materials: this share of the value a job adds. */
export const MATERIALS_SHARE = 0.6;
/** List price a point of work adds (equipment; rounds are by the batch). */
const VALUE_PER_POINT = 4_000;

/** Feeder items: what the better thing is made from. */
const FEEDERS: Partial<Record<ItemId, Partial<Record<ItemId, number>>>> = {
  "pistol-sd": { pistol: 1 },
  "smg-sd": { smg: 1 },
  "rifle-sd": { rifle: 1 },
  "m110-sd": { m110: 1 },
  "stf-vest": { "soft-vest": 1 },
  "heavy-plate": { "tactical-vest": 1 },
  "trauma-kit-adv": { medkit: 1 },
  "vampire-sedative": { sedative: 1 },
  ...Object.fromEntries(
    AMMO_IDS.filter(
      (id) => AMMO[id].calibre === "bolt" && id !== "bolt-standard" && !!AMMO[id].cost,
    ).map((id) => [id, { "bolt-standard": CALIBRES.bolt.batch }]),
  ),
};

const valueOf = (inputs: Partial<Record<ItemId, number>> | undefined) =>
  Object.entries(inputs ?? {}).reduce((t, [id, n]) => t + ITEMS[id as ItemId].cost * (n ?? 0), 0);
const isRound = (id: ItemId) => id in AMMO;

/** A workshop job for every item with a price that has none written. */
const GENERATED: ProjectDef[] = ITEM_IDS.filter(
  (id) => ITEMS[id].cost > 0 && !isRound(id) && !WRITTEN.some((p) => p.item === id),
).map((id) => {
  const d = ITEMS[id];
  return {
    id: `make-${id}`,
    kind: "engineering",
    name: d.name,
    skills:
      d.use === "heal" || d.use === "inject" || d.use === "throw"
        ? { chemistry: 1 }
        : d.use === "device" || d.use === "launch" || d.slot === "head"
          ? { electronics: 1 }
          : { ballistics: 1 },
    points: 1,
    cost: 0,
    requires: d.requires ? [d.requires] : [],
    repeatable: true,
    item: id,
    outcome: `${d.name}, into the armoury.`,
    proposal: d.description,
    findings: `${d.name} in the armoury.`,
  };
});

/** Every equipment job on the one rule: feeders, materials, work. Jobs that use up a sample keep theirs. */
const manufactured = (p: ProjectDef): ProjectDef => {
  if (!p.item || p.consumes || p.needs || !ITEMS[p.item].cost) return p;
  const inputs = FEEDERS[p.item];
  const added = ITEMS[p.item].cost * (p.yields ?? 1) - valueOf(inputs);
  return {
    ...p,
    ...(inputs ? { inputs } : {}),
    cost: Math.round(added * MATERIALS_SHARE),
    points: isRound(p.item) ? p.points : Math.max(1, Math.round(added / VALUE_PER_POINT)),
  };
};

export const PROJECTS: ProjectDef[] = [...WRITTEN, ...GENERATED].map(manufactured);

const byId = new Map(PROJECTS.map((p) => [p.id, p]));
export const projectById = (id: string) => byId.get(id);
export const isProjectId = (id: unknown): id is string => typeof id === "string" && byId.has(id);

/** Effect sizes, kept here so they're easy to tune. */
export const RESEARCH_EFFECTS = {
  /** Advanced Trauma I: hp healed per day (from HEAL_PER_DAY, 6). */
  healPerDay: 9,

  /** Network science: the chance a piece of supporting evidence turns up a follow-up lead. */
  followUps: 0.3,
  /** Chronobiology: added to the share of SIGINT and OSINT leads that are real. */
  chronobiology: 0.1,
  /** Trace evidence: added to a cover-up's chance. */
  traceEvidence: 0.1,
  /** Forensic genetic genealogy: the chance a sample brought home names a relative. */
  genealogy: 0.25,
  /** Tracking tags: the chance a released thrall leads to its house. */
  trackingTag: 0.6,
  /** Forensic epidemiology: how much likelier Find picks a feeding operation. */
  epidemiology: 1.5,
  /** Haem chelation: turns a vampire hit by a chelation bolt stays feral. */
  chelation: 3,
  /** Haematology: vitality for every agent. */
  vitality: 5,
  /** The Spiritual Exercises: Faith for every operative and recruit. */
  faith: 5,
  /** Pastoral theology: support a released thrall brings its home region. */
  releasedThrall: 0.2,
  /** Pheromone resistance: taken off every vampire's will. */
  will: 10,
  /** Torpor metabolism: TU off finishing a body. */
  finishLess: 5,
  /** The laboratory and workshop refits: how much faster scientists and engineers work. */
  labRefit: 1.2,
  workshopRefit: 1.2,
  /** Genetic obfuscation: the share of a tissue sale's secrecy cost still paid. */
  obfuscatedSale: 0.5,
  /** Narrative control: the chance a civilian's sighting costs no secrecy. */
  narrativeControl: 0.5,
  /** Station retrofit: SIGINT rate in the station's region, and next door. */
  sigintOwn: 1.3,
  sigintNeighbour: 1.5,
};
