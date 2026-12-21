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
* **Every proposal runs the same way** (user, 2026-12-19): the problem in
  the field, then what we need ("We need …": the benefit telegraphed, never
  the item named), then "This study will …".
* **Dr. Lehmann's own messages are not reports** (user, 2026-12-19): she
  speaks personally and conversationally. She is cheerful, a little quirky
  and dedicated, takes the war as deadly serious, and is personally set on
  bringing every operator home. Each finished topic's notice comes from her
  with a line of her own (`data/lehmann.ts`) while she is on the staff;
  without her, the laboratory's plain notice.
* **Findings are cut and dry** (user): what was found, in a few
  sentences. A topic with history behind it (the Archives, Palaeography's
  sequels, the Fournier register, the Perfecti strain) adds a full write-up
  to the **Archive** ([story.md](story.md)), and its report a button to read
  it there. A house's Analysis button opens its dossier.

## The spine

User, 2026-12-19 (the research rework, from the draft in
`docs/research-tree.json`): research keeps pace with the houses. Fewer,
cheaper gates; each house fought opens its own branch, so the player picks
what to chase.

| Topic | Needs | Gives |
|---|---|---|
| Vatican Digital Archives I | — | Montségur 1244 and the Perfecti; the **Biopsy kit** |
| Vatican Digital Archives II | Archives I | The houses spread worldwide: **fuel tanks** |
| Vatican Digital Archives III | Archives II | Reading the old hands; the containment room |
| Vampire Physiology I | Archives I, a vampire sample (or a captive) | **Silver rounds**; tissue sells higher |
| Analysis: *house* (×6) | Physiology I, a sample of that house | Its band, weaknesses, silver and the three rumours; its **silencer bolt** |
| Vampire Physiology II | Physiology I | Why light and fire burn them; what the sleep is |
| Vampire Physiology III | Physiology II | Their senses: **flashbang** |
| Biocontainment | Physiology II, Archives III | The **BSL-4 suite** |
| The Provirus | Biocontainment, Physiology III, **every elder's sample but the Perfecti's** [BSL-4] | The viral genome; where each house split from the root |
| The Perfecti strain | Provirus, Analysis: Perfecti, a Perfecti sample [BSL-4] | One infection in 1244, Agnes its root; the **Montségur silencer** and **knife** |

**Analysis: Perfecti brings the fall** of Padova ([story.md](story.md)).
**Elder samples are never used up** by research: the Provirus needs all
five at one base (every house but Agnes's). Each Montségur silencer or knife uses up a Perfecti sample.

Through the acts ([story.md](story.md)): Act I (Padova) Archives,
Physiology and Analysis: Perfecti. Act II: each lesser house's lair
destroyed brings home its elder's sample (always, kit or none); with all
five the Provirus, then the Perfecti strain. Act III opens with the strain.
Without the Montségur silencer or knife, Agnes heals 15 a turn, rises after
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
  (each house's Analysis). **RESTRICTED** for science that stands on its own:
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
| Vampire | any refined vampire | Physiology I; that house's Analysis and branch |
| Feral | a feral (a starving house) | Combat stimulants |
| Elder | an elder | the Provirus (all five); also counts as its house's sample |

A house's branch, each after its Analysis and needing a sample of that
house (any of its vampires; user, 2026-12-19: an elder's came too late for
the goggles to matter):
Ashgrove **Narrative control**, Huaca **Feral neuropathology**, Sahel
**Advanced ballistics**, Jade **Multispectral imaging**, Nullarbor
**Porphyrin photochemistry**; the Perfecti's is Pheromone resistance (after
its Analysis, with a vampire captive) and the strain itself.

Samples are material like a captive: at a base with a laboratory and a
scientist; [BSL-4] topics need them in a BSL-4 suite. Silencer bolts, the
Montségur silencer and knife and haem serum use samples up (an elder's
never: research and silencer bolts take another of that house's if one is
there); vampires' and ferals'
samples also sell as tissue. Also material: **captives** (thrall or
vampire), **artifacts** (support or sale). Interrogation is paused until it
is designed as a mechanic.

## The houses' weaknesses

Each house's strain is rolled from the campaign seed (`data/strains.ts`):

* **Band**: UVB 308, UVA 365 or violet 405 nm. UV gear on band ×1.6;
  broadband (sun, the Sparkle) ×1.
* **Two weaknesses** from the pool; no two houses share both.
* **Silver**: ×0.8–1.5 (Huaca from the top half).

| Weakness | In battle | Rumour |
|---|---|---|
| Photic seizure | a flashbang costs them twice the TU | "Cannot abide the dancing lamp" |
| Cold torpor | torpor 2 turns longer | "Sleeps through the winter" |
| Circadian lock | by day they sleep through gunfire for 2 turns | "The dead sleep at noon" |
| Acoustic | a flashbang costs them twice the TU | church bells |
| One compound | with Pheromone resistance, their domination fails | incense |
| Thin skin | fire ×1.5 | "The fire takes them like straw" |
| Slow clotting | a haemolytic hit costs 30% TU, not 20% | "They bleed like the living" |

Folklore is the truth garbled: no garlic, no stakes. **The physics is
always real**; knowledge only tells the player what to carry. Three ways
to learn: **rumours** (a house's Analysis names three, one true),
**observation** (the log notes an unusual result in sight of the team; the
Bloodlines screen marks it *suspected*), **science** (the Analysis
confirms all). Each house's fixed trait ([tactical.md](tactical.md)) has a
counter: Jade multispectral goggles, Huaca haemolytic rounds, Carcassonne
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
| Containment | Archives III | holds captives |
| Tradecraft academy | Advanced case officer training | trains case officers |

One of each a base, hidden until researched, flat upkeep. **Refits**
(workshop jobs, 400k each, for every base): the laboratory refit (after
Laboratory automation) and the workshop refit (after Precision tooling)
make scientists and engineers 20% faster.

## Branches

**Medicine**: Advanced Trauma I (faster healing) → II (advanced trauma
kit) → III (the jet's surgical module) · Haematology (+5 Vitality to all;
tissue sells higher) → Tissue regeneration (haem serum, a quarter of a
sample each).

**Weapons**: Haemolytic chemistry (haemolytic rounds, crossbow and
bolts) · Metalloporphyrins (after the Provirus: coated knife and bolts) ·
Porphyrin photochemistry (a Nullarbor sample; no gear of its own) → Pulsed xenon
(Sparkle) → Excimer lasers (excimer lance) · Pyrotechnics (incendiaries) ·
Advanced ballistics (a Sahel sample: the CADEX and .338 on the market).

**Armour**: Composite armour → Shear-thickening fluid (STF vest) → Boron
carbide (heavy plate).

**Senses and sleep**: Vampire Physiology III (flashbang) → Torpor
metabolism (finishing costs 5 TU less) · Vampire sedation (needs vampire
material: the vampire sedative, an injector and a bolt).

**Faith and the mind**: Spiritual Exercises (+5 Faith to all) →
Discernment of spirits (a dominated operative loses half a turn) · Thrall
dependence (needs a thrall captive) → Pastoral theology (the Chapel; a
released thrall raises support) · Pheromone resistance (domination will
−10).

**Feral**: Feral neuropathology (a Huaca sample: each house's feeding shown)
→ Haem chelation (chelation bolts) · Forensic epidemiology (targeting picks
feeding operations ×1.5) · Combat stimulants (a feral sample: the combat
stim, +20 TU to an operative at once).

**Intelligence**: Signal processing (station retrofit, SIGINT centre level
2) → Network science (more follow-up leads) → Cryptanalysis (SIGINT +10%) ·
Credibility assessment (CI +10%) · Chronobiology (SIGINT and OSINT leads
more often real) · Multispectral imaging (a Jade sample: the goggles) ·
Doppler sensing (motion tracker) → Tracking tags.

**Covert**: Trace evidence (cover-ups +10) · Non-attributable routing
(OSINT +10%) → Genetic obfuscation (a tissue sale costs half the secrecy) ·
Advanced case officer training (the tradecraft academy) · Narrative control
(an Ashgrove sample: half of civilian sightings cost no secrecy) · Forensic
genetic genealogy (a sample brought home may name a relative).

**Lore**: Archives III → the Fournier register (HUMINT +10%).

**Facilities**: Laboratory automation, Precision tooling (the refits).

| House | Analysis's records | The Provirus shows |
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
| Montségur silencer, Montségur knife | Agnes silenced; on her in torpor, she dies at once |
| Chelation bolt | the vampire hit goes feral for 3 turns |
| Sparkle | UV to vampires within 2 tiles; bodies in torpor there turn to ash |
| Flashbang | everyone within 2 tiles, ours too, starts the next turn 50 TU short at the centre, less further out (as the M67); photic and acoustic houses' vampires twice that |
| Excimer lance | UV: no armour, ×1.6 on band, what they drop is ash; 20 tiles |
| STF vest, heavy plate | armour 0.35 concealable, 0.65 (with its helmet) |
| Multispectral goggles | the head: sight in the dark; vampires seen day or night, the Jade Court's hidden too |
| Motion tracker | shows enemies near for a turn |
| Combat stim | +20 TU to an operative at once (one use) |
| Haem serum | heals 25, then 5 a turn for 3 |
| Sedative, vampire sedative | injector or bolt: a thrall sleeps; a vampire badly hurt goes into torpor and stays down (tactical.md) |
| Advanced trauma kit | heals 20, two uses |

The head takes one thing: the multispectral goggles or the UAS goggles
a drone pilot needs. The crossbow and the coated knife reward stealth.

## Pace

Points are scientist-days at 2.25 a day (1.5, sped up by half: user, the
tree was too slow); a mid-tree topic is about 9 days with a lab of 10, and
Archives I about 19 days with the two scientists Padova starts with. The whole tree is about 9,100 points (cut from 14,400 in the 2026-12-19 rework): a good player gets
through 65–75% of it, as in an X-COM run, and per-house and feral topics
open only with samples of what they've fought.

## Not built

* Bomb-pulse dating (it would give a lead's truth away), Digital forensics
  (phones and laptops come from dens now: it could shorten DOMEX).
* Samples decaying outside a BSL-4 suite; the lumen gallery.
* Withdrawn in the rework (2026-12-19): the lumen lamps, UHMWPE vest,
  thermal sight and ISR drone (`requires: WITHDRAWN`; saves keep any held).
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
