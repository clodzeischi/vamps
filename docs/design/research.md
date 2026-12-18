# Research: the tree

Built, except where "Not built" says otherwise. Topics, points, skill
weights and prices live in `data/research.ts` and `data/equipment.ts`; this
doc is the shape and the intent. How projects run (staff, queues, the
research screen): [base.md](base.md). Research never gives intel points:
where it helps the hunt, it makes a discipline of the section more
productive or turns up leads ([intelligence.md](intelligence.md)).

## Shape

* A **story spine** defeats Agnes (as in X-COM); combat, intelligence and
  lore **branches** grow off its beats.
* **Three to start**: Vatican Digital Archives I, Field medicine, Signal
  processing. A topic shows once what it needs is done; one that needs
  material (a sample, a captive) shows greyed, saying what it waits for,
  until the material is at a base with a laboratory.
* **Science only**: every topic is worked by the scientists' Biology,
  Psychology, Physics and Humanities. Vampirism is a retrovirus.
* **The game feeds it**: tissue sampled in battle opens the tree. What the
  player fights decides what they can learn.
* **No cheating**: each house's weaknesses are rolled at campaign start.
* Each topic has a proposal (hints only), findings, an assessment, a plain
  outcome and a classification (base.md, "The research screen"). Shown as
  the section's files (user): a proposal is one marked paragraph; done, a
  **final report** memo (for the Cardinal Prefect, from the Director of
  Research): Findings, Assessment, Applications, and where there is one a
  **Release**, each portion-marked ((R), (CDF), (OPV)), banners top and
  bottom.
* **Written for an intelligence officer, not a thriller reader** (user,
  2026-12-15): a field-manual register. A proposal states the requirement
  and what "this study will" do; findings are results, with measurements;
  an assessment gives confidence ("we assess with high confidence"), the
  implication, a "Caution:" where one applies, and "Recommend …". No
  similes, jokes or dramatic lines.
* **Findings are cut and dry** (user): what was found, in a few
  sentences. A topic with history behind it (the Archives, Palaeography's
  sequels, the Fournier register, the Family Tree) adds a full write-up to
  the **Archive** ([story.md](story.md)), and its report a button to read it
  there. A Lineage's button opens its house's dossier.

## The spine

| Topic | Needs | Gives |
|---|---|---|
| Vatican Digital Archives I | — | Montségur 1244 and the Perfecti; the **Biopsy kit** |
| Vatican Digital Archives II | Archives I | The houses spread worldwide: **fuel tanks** (a job on an aircraft: more reach) |
| Vampire Physiology I | Archives I, a vampire sample (or a captive) | **Silver rounds**; tissue sells higher |
| The Perfecti strain | Physiology I, any Perfecti sample | Her strain, nearly whole; at 70% it brings the fall (story.md); done, the hunt for other elders |
| Vampire Physiology II | Physiology I | Why light and fire burn them; what the sleep is |
| Biocontainment | Physiology II | The **BSL-4 suite** |
| The Provirus | Biocontainment [BSL-4] | The viral genome: opens Strains, Lineages, Antisense, Metalloporphyrins |
| Lineage: *house* (×6) | Provirus, that house's elder sample [BSL-4] | Where the house split from the root (a chronicle page) |
| The Family Tree | The three heads' Lineages: Ashgrove, Jade, Nullarbor ([story.md](story.md), the fronts) | One infection in 1244, Agnes its root; every discipline +5% |
| The Root Strain | Family Tree, the Perfecti strain, a Perfecti sample [BSL-4] | The **Montségur silencer** (each uses up a Perfecti sample) |

Through the acts ([story.md](story.md)): Act I (Padova) Archives,
Physiology and the Perfecti strain, whose work brings the fall. Act II:
Biocontainment and the Provirus; each lesser house's lair destroyed brings
home the elder sample its Lineage needs (always, kit or none); it ends with
the Root Strain, from the tree, her strain and her house's blood (the
Perfecti Sample carried out of Padova). Act III: the bolts used on her. Without the Montségur silencer, Agnes heals 15 a turn, rises after
one turn of torpor and can't be finished; an auto-resolved strike on her
lair fails without one.

## Classification and release

User, 2026-12-13: a topic is marked by what it says, not by what it is
worth. Because it deals with vampires, **Vampire Physiology is CDF ONLY**;
only the Congregation and above may know vampire specifics. What makes it
sellable is a portion mark, not a lower banner.

* A report is **CDF ONLY** if its findings turn on what the enemy is: the
  provirus, their light sensitivity, their senses, their blood, their
  domination, the houses' traffic. **OPV ONLY** for targeting-grade work
  (each house's Strain). **RESTRICTED** for science that stands on its own:
  trauma medicine, armour, optics, signal processing.
* Science the world already has (`trade: { public: true }`) is never
  OPV ONLY. Its report may be CDF ONLY where it turns the science on the
  enemy: the science is public, our use of it is not.
* A topic with a civil application carries a **Release (R)** paragraph
  (`release` in `data/research.ts`): the same work with the enemy taken
  out, named for what the buyer thinks they are getting — an anonymous
  donor series, a porphyria variant, a sleep-disorder cohort, three
  published network datasets. It says plainly what was held back.
* **Only the (R) portion is sold** ([economy.md](economy.md)): the Order
  never puts a CDF file on the dark web, and a topic without a release
  paragraph can't be sold at any price. Six topics have one: Vampire
  Physiology I, Porphyrin photochemistry, Pheromone resistance,
  Haematology, Network science, Chronobiology.

## Tissue samples

The **Biopsy kit** (4 samples, refilled at home): next to a vampire in
torpor, or destroyed and not burnt, take a **sample** of its house and
kind. Burning a vampire for good and sampling it pull against each other.
A won auto-resolved strike samples up to four bodies per kit carried.

| Kind | From | Opens |
|---|---|---|
| Vampire | any refined vampire | Physiology I; that house's Strain |
| Feral | a feral (a starving house) | the feral branch |
| Elder | an elder | that house's Lineage |

Samples are material like a captive: at a base with a laboratory and a
scientist; [BSL-4] topics need them in a BSL-4 suite. Silencer bolts, the
Montségur silencer and haem serum use samples up; vampires' and ferals'
samples also sell as tissue. Also material: **captives** (thrall or
vampire), **artifacts** (support or sale). Interrogation is paused until it
is designed as a mechanic.

## The houses' weaknesses

Each house's strain is rolled from the campaign seed (`data/strains.ts`):

* **Band**: UVB 308, UVA 365 or violet 405 nm. UV gear on band ×1.6;
  broadband (sun, flares, the Sparkle) ×1.
* **Two weaknesses** from the pool; no two houses share both.
* **Silver**: ×0.8–1.5 (Huaca from the top half).

| Weakness | In battle | Rumour |
|---|---|---|
| Photic seizure | a strobe stuns them a turn | "Cannot abide the dancing lamp" |
| Cold torpor | torpor 2 turns longer | "Sleeps through the winter" |
| Circadian lock | by day they sleep through gunfire for 2 turns | "The dead sleep at noon" |
| Acoustic | a flashbang stuns them 2 turns | church bells |
| One compound | with Pheromone resistance, their domination fails | incense |
| Thin skin | fire ×1.5 | "The fire takes them like straw" |
| Slow clotting | a haemolytic hit costs 30% TU, not 20% | "They bleed like the living" |

Folklore is the truth garbled: no garlic, no stakes. **The physics is
always real**; knowledge only tells the player what to carry. Three ways
to learn: **rumours** (a house's History names three, one true),
**observation** (the log notes an unusual result in sight of the team; the
Bloodlines screen marks it *suspected*), **science** (the house's Strain
confirms all). Each house's fixed trait ([tactical.md](tactical.md)) has a
counter: Jade thermal sights, Huaca haemolytic rounds, Carcassonne
discernment and blockers, Nullarbor UV gear, Ashgrove and Sahel thrall
work.

## Feeding: feral and refined

Each house's **feeding** (0–100, drifting back to 70) rises 3 when a
feeding operation runs its course, falls 10 when we foil one (4 for any
other operation). Below 40 every other vampire comes **feral**; below 20
all but the elder. Ferals: +4 TU, no domination, sloppy (leads on the
house are real 10 points more often). Starving a house trades a harder
fight up close for surer leads and feral samples.

## Rooms

| Room | From | Does |
|---|---|---|
| BSL-4 suite | Biocontainment | virology on samples and captives |
| Chapel | Pastoral theology | +1 Faith per whole week at home (to 70) |
| Lumen gallery | LED arrays | vampires burn inside it in base raids (**not built**: waits for base raids) |

One of each a base, hidden until researched, flat upkeep.

## Branches

**Medicine**: Field medicine (faster healing) → Combat surgery (advanced
trauma kit) → Haematology (+5 Vitality to all; tissue sells higher) →
Tissue regeneration (haem serum).

**Weapons**: Haemolytic chemistry (haemolytic rounds, crossbow and
bolts) · Metalloporphyrins (coated knife and bolts: the silent kill) ·
Antisense silencing (a silencer bolt per house whose Strain is done) ·
Porphyrin photochemistry (UV flare) → LED arrays (lumen lamps) → Excimer
lasers (excimer lance) · Pulsed xenon (Sparkle) · Pyrotechnics (magnesium
shells).

**Armour**: Composite armour → Bite-resistant weave (UHMWPE vest) →
Shear-thickening fluid (STF vest) → Boron carbide (heavy plate).

**Senses and sleep**: Sensory physiology (strobe, flashbang) ·
Thermoregulation (thermal sight) · Torpor metabolism (finishing costs
less) → Vampire sedation (needs vampire material: the vampire sedative,
an injector and a bolt, to take vampires alive) · Pheromone resistance (vampires land fewer blows).

**Faith and the mind**: Spiritual Exercises (+5 Faith to all) · Domination
neurology (needs a vampire captive: domination will −10) → Discernment of
spirits (a dominated operative loses half a turn) · Thrall dependence
(needs a thrall captive: turning thralls easier) → Pastoral theology (the
Chapel; a released thrall raises support).

**Feral** (needs a feral sample): Feral neuropathology (each house's
feeding shown) → Haem chelation (chelation bolts: the vampire hit goes
feral 3 turns) · Forensic epidemiology (targeting picks feeding operations
×1.5).

**Intelligence** (each a lasting boost to a discipline): Signal
processing (station retrofit, SIGINT centre level 2) → Network science
(more follow-up leads) → Cryptanalysis (SIGINT evidence stronger) ·
Credibility assessment (CI +10) · Chronobiology (SIGINT and OSINT
leads more often real) · Multispectral imaging (the goggles) · Doppler
sensing (motion tracker) → Persistent ISR (ISR drone) · Tracking tags (a
released thrall leads to its house's operation).

**Forensics**: Forensic pathology → Trace evidence (cover-ups +10) ·
Stable isotopes (OSINT +10%) · Forensic genetic genealogy (a sample
brought home may give a HUMINT lead on its house).

**Lore**: Strain: *house* (its band, weaknesses and silver; with
Antisense, its silencer) · Palaeography → History: *house* (three
rumours, one true) · the Fournier register (HUMINT +10%).

| House | History | Lineage shows |
|---|---|---|
| Ashgrove | the Salem examinations (1692) | split ~1636–40 at Amsterdam, via the Separatists to New England; sister to Nullarbor |
| Huaca | the trials for the extirpation of idolatry, Lima (1610–1660) | split ~1620 at Potosí, through the Genoese credit on its silver |
| Perfecti | the Doat collection (Montségur depositions) | closest to the root; the oldest branch alive |
| Sahel | the Timbuktu manuscripts | split ~1340 through Majorca's map-makers trading with Mali |
| Jade | the Jinyiwei archive | split ~1575 at Macau (not on the Silk Road, as the Court claims) |
| Nullarbor | the VOC archive | sister to Ashgrove: Cornelis Vos took it at Amsterdam before the VOC sent him east |

## Items

Researched items are **made, not bought** (a production queue per base,
delivered to its armoury). The dark web sells items of public science
from the start, and ours once we've sold the research and it's got out
([economy.md](economy.md)). What each does in battle:

| Item | In battle |
|---|---|
| Silver rounds (9 mm, 5.56, 7.62) | silver harm: people resist half, vampires take ×1.25 times the house's silver |
| Haemolytic rounds | haemolytic harm (vampires ×2, people half); a vampire hit loses 20% of its next turn; one dropped dies when its torpor ends |
| Incendiary rounds, shells, bolts, 84 mm (Pyrotechnics) | a share of fire; enough of it burns a body in torpor to ash |
| Crossbow | silent, 12 tiles, one bolt; standard, coated, explosive, incendiary, haemolytic, silencer and chelation bolts |
| Coated bolt / knife | haemolytic harm; one dropped never rises |
| Silencer bolt | its house's vampire loses its armour and never rises |
| Montségur silencer | the same, for Agnes |
| Chelation bolt | the vampire hit goes feral for 3 turns |
| UV flare | vampires can't enter the lit tiles |
| Sparkle | UV to vampires within 2 tiles; bodies in torpor there turn to ash |
| Strobe / flashbang | dazzle or stun (see the weaknesses) |
| Lumen lamp, excimer lance | UV: no armour, ×1.6 on band, what they drop is ash; lamp 4 tiles, lance 20 |
| UHMWPE vest, STF vest, heavy plate | armour 0.2 (claws −30%), 0.35 concealable, 0.65 (with its helmet) |
| Multispectral goggles, thermal sight | the head: sight in the dark; vampires seen day or night |
| Motion tracker, ISR drone | show enemies near for a turn; the open ground round for 3 turns |
| Haem serum | heals 25, then 5 a turn for 3 |
| Sedative, vampire sedative | injector or bolt: a thrall sleeps; a vampire badly hurt goes into torpor and stays down (tactical.md) |
| Advanced trauma kit | heals 20, two uses |

The head takes one thing: the multispectral goggles, a thermal sight or the UAS goggles
a drone pilot needs. The crossbow and the coated knife reward stealth.

## Pace

Points are scientist-days at 2.25 a day (1.5, sped up by half: user, the
tree was too slow); a mid-tree topic is about 9 days with a lab of 10, and
Archives I about 19 days with the two scientists Padova starts with. The whole tree is about 14,400 points: a good player gets
through 65–75% of it, as in an X-COM run, and per-house and feral topics
open only with samples of what they've fought.

## Not built

* Bomb-pulse dating (it would give a lead's truth away), Digital forensics
  (phones and laptops come from dens now: it could shorten DOMEX).
* Samples decaying outside a BSL-4 suite; the lumen gallery.
* Bodies as targets (a haemolytic bolt finishing one from range, a lamp
  burning one); thin skin's longer burn; a feral's next target marked;
  ferals that never retreat; the Chapel restoring after domination.
* Most of the new gear in auto-combat (it reads silver and thin skin only).

## Open questions

* **Salaries**: 25 scientists at $20k is more than a working base earns;
  X-COM spent about a quarter of income on research. Proposal: $12k for
  scientists and engineers; re-check with `npm run batch`.
* **Bots** research almost nothing in a batch and don't use the new items:
  they need a research order and item use, or the batch numbers drift.
