# Story: lore, campaign arc, people

## Premise

**OPV, Ordo Potestatis Vera**: a secret branch of the Inquisition inside the
Vatican, fighting a covert (later open) war against vampires.

* In 1244 the Church burned the Cathar *Perfecti* at Montségur. Some
  survived, carrying a retrovirus: enormous tissue repair at the cost of
  haemophagy and photosensitivity. The OPV is the Church cleaning up its own
  failure, one reason the Vatican wants it secret.
* **Records read as records** (user): every text from our files, archives or
  studies (chronicles, elder profiles, research findings) is written as an
  intelligence assessment, case file or court record: dated, sourced, with
  stated confidence, no flourishes. The fantasy is running a believable
  intelligence service (Nolan, Villeneuve), not the monsters.
* **Science, not mysticism.** Stakes do nothing. Chemistry and physics work:
  the haemolytic agent gels their blood, fire cauterises, UV burns.
  Bullets and blades only put a vampire into torpor.
* Six **bloodlines (sigils)**, each territorial: every region is exactly one
  line's homeland, and a line operates only there (`data/bloodlines.ts`).

| Bloodline | Home | Elder |
|---|---|---|
| House Ashgrove | N. America | Josiah Ashgrove, the Patriarch (Bristol deacon, 1636; the Ashgrove Foundation; Salem 1692) |
| The Huaca Line | S. America | Inés Quispe Sisa, the Silver Widow (Potosí, c. 1590; buried three times) |
| The Carcassonne Perfecti (the **Serpenta Sigil**) | Europe | **Agnes of Toulouse**, the Last Perfect (walked out of the fire at Montségur) |
| The Sahel Brood | Africa | Zahra of Taoudenni, the Salt Queen (1340s) |
| The Jade Court | Asia | Shen Wuyou, the Chancellor (Ming secret police, 1570s) |
| The Nullarbor Kin | Oceania | Cornelis Vos, the Wreck-Lord (VOC under-merchant, wrecked 1641) |

Tactical traits per line are in [tactical.md](tactical.md).

## Campaign arc (from the user's book)

Target length about 12 months: Act I ~1.5, Act II ~9, Act III ~1.5.
Code: `sim/campaign/story.ts`, `GameState.story`.

**Act I: the fall.** Padova hunts Agnes. The only objective at the start
is "Find and destroy Agnes of Toulouse"; the tissue sample joins it once
Vatican Archives I says why we need one. A small economy, effectively a
tutorial. Scripted beats (`BEATS`, each plays once) push the player to build
abroad:

| When | Beat |
|---|---|
| Day 0 | "OPV's Standing Orders", the cardinal's briefing: her trail goes cold in France; build a SIGINT station there and have the section find informants. One of her dens is in France from the start (Toulouse unless the seed put one there) |
| Day 6, 11 | Volunteers in São Paulo and Boston |
| A station (or base) in France is ready | One of her nests feeds in Lyon (12 days), found by the section like any operation; no lead is handed over |
| Day 17 | An Ashgrove den in Boston only an armed team based abroad can reach. Ignored: US Northeast support −0.8 |
| Day 24 | "The name Agnes" |
| The Perfecti strain's work begins | "If she learns of it": the work will bring her to Padova |
| Day 34, or the strain's work begun | "Where would we go?" (only with no base outside Europe) |

## Guidance (user)

The cardinal coaches Act I in role, as in XCOM 2, but **guidance, never
control**: nothing is locked and nothing waits on it. The player turns it
off at the start ("Cardinal's guidance" beside Begin the war, on by
default); the story beats above play either way. Code:
`sim/campaign/guidance.ts`.

* Each step is a message from him when the player reaches something hard
  to read; some leave **secondary objectives**, ticked when done and
  dropped once the next step has come (or two days on).
* A step in the chain plays when the one before is done, or a few days
  after it anyway, so a player who goes their own way isn't left waiting.
  At most one message every 12 hours.
* His words name no buttons; the objectives' tooltips say where.

| Step | Plays when | Objectives |
|---|---|---|
| The briefing | Day 0 (adds: the section works the top task; pick its lead) | SIGINT station in France; a source requirement in France |
| Working quietly | Both begun (or 8 days on) | Convert two H&K 416s to suppressed |
| The laboratory | Ordered (or 3 days on); the lead scientist | Research Vatican Digital Archives I |
| Reading a lead | The first lead a team could go to: confidence is a probability; develop or commit; a false raid in tactical kit costs | |
| Before the team goes | After it, a lead in Europe: posture is what they carry | |
| Bring one back | Archives I done: sample before burning | Make a biopsy kit (then the sample objective above) |
| The first month's accounts | The first month-end: stipend, support, three months in debt | |
| Keeping it quiet | The first cover-up offered: secrecy, and what zero means | |

**The fall** is set by the science (user): a tissue sample from any of
the Perfecti (a nest's, a den's) lets the laboratory study **the Perfecti
strain**, and when that work is **70% done** she knows how close we are
and brings the Sigil down on Padova (`STRAIN_FALL`). A player who gets
there fast gets hit fast. If the work never gets that far, she attacks
anyway on a random day between 60 and 75. The assault is timed for when
the team is home (at least 3 operators). The staff carry out the sample
and the research under way ("We got out with the Perfecti tissue
sample"); research is the Order's, not Padova's.

**The other elders.** When the Perfecti strain is finished (after the
fall), the cardinal: "We have learned a great deal about the Perfecti, the
original strain, but some of the genetic data is incomplete... we will
need to supplement it with genetic material from at least two other
elders" (three on Grand). That sets Act II's hunt: the same number of
lesser houses destroyed reopens Europe, and their elders' samples (a won
lair always brings its elder's home) give the Lineages the Family Tree
needs, then the Root Strain and the Montségur silencer
([research.md](research.md)).

**The battle for Padova** is a doomed horde battle against Agnes's elites
([levels.md](levels.md), Defence), not one that can be won: the extraction
zone is on the roof, and each wave held gets more staff out before the
team escapes. Research progress is the Order's, not Padova's, so it
survives the fall; Padova's workshop orders and stores do not. Until the
battle is built it is auto-resolved (`holdPadova`, `sim/campaign/story.ts`):
the operators at home fight three growing waves in the auto-combat, a share
of the staff (as the refuge has beds) gets out for each wave held, the dead
are mourned and the living leave by the roof. Tuned to be a slaughter: one
wave held at most, now and then none. The random day comes from the seed
(`fallDay`); the strain's work at 70% sets `fallAt` to now.

Every installation in Europe is lost; operatives in the field and aircraft in
the air survive. Stranded teams fly to the nearest base abroad if in
range, else go overland (4 days + 1 per 600 nm; half with a facilitator's ratline) and
the aircraft is abandoned.

**Act II: the hostage years.** The Vatican is held hostage. The second cell
is whatever the player built abroad. With nothing abroad, a **church cell**
activates (4 rookies, 6 beds, room for one aircraft, nothing else, $60k a
month) in the region of the best HUMINT agent, else the best-supported
region outside Serpenta territory. Rules: stipend at 20/35% by lesser
sigils broken; Europe pays nothing and is closed except through access
agents; Agnes runs no operations. **Secrecy 0 = Agnes exposes the Order**:
open war, stipend gone for good.

**Act III: the return.** Two of the five lesser bloodlines destroyed (three on Grand)
reopens Europe (+1 support, stipend 75%, Agnes active again) and unlocks
her network again: her lair at Montségur is found by climbing the Perfecti
like any other house's (den clues and lair intel from Act I are kept). **Victory: Agnes's
lair destroyed.** Remaining lines scatter. Agnes can't be kept down without
the **Montségur silencer**, the end of the research spine (the Root Strain,
from a Perfecti elder sample: [research.md](research.md)).

Bloodlines are destroyed by climbing their network to the lair and striking it ([intelligence.md](intelligence.md)). A
destroyed line's operations stop, its homelands gain support, and the
survivors grow 20% bolder.

## The cardinal

**Cardinal Ettore Valsecchi**, Prefect of the OPV, is the quest giver
(`public/assets/portraits/cardinal.jpg`). He signs the briefings, adds a line
before every lead (by source and act), returns after the fall on "the reserve
channel", sends eight lore-only dispatches from Europe through Act II (every
12–20 days; silent if exposed), and closes the war at Montségur.

Leads can show a scene in place of his portrait: SIGINT uses the radio tower
(`sigint.jpg`), HUMINT the stairwell brush pass (`humint.jpg`).

## Elders and chronicles

Data in `data/people.ts` (elders) and `data/lore.ts` (chronicles). The
Bloodlines screen shows What we know as one paragraph under a
[CLASSIFIED: OPV ONLY] marking, growing by one entry per page (a raid, snatch or
questioning; `knowledgeOf`; nothing says what is still to come): history and the elder's name, then portrait
and bio, methods today, a secret or weakness, and when the lair is found,
where the elder sleeps (never a named city). Agnes's first two are known from the
start. Elders speak when their lair is found and appear when their line
dies; Agnes signs the fall and the exposure.

**Portraits**: 480×600 JPEG, quality 70, about 50 KB, cropped from renders.
Each elder has a `prompt` in `ELDERS`; use it with: "photorealistic
cinematic portrait, 2:3, half-length, dramatic low-key lighting, muted
palette, shallow depth of field, looking slightly past the camera".
