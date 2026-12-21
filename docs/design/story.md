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
| The Huaca Line | S. America | Inés Quispe Sisa, the Silver Widow (Potosí, born c. 1575, sold to Agnes as a girl and raised as her daughter; turned at about 45, c. 1620; buried three times) |
| The Carcassonne Perfecti (the **Serpenta Sigil**) | Europe | **Agnes of Toulouse**, the Last Perfect (walked out of the fire at Montségur) |
| The Sahel Brood | Africa | Zahra of Taoudenni, the Salt Queen (the Taghaza salt road, 1340s; named for Taoudenni, where the trade moved c. 1590) |
| The Jade Court | Asia | Shen Wuyou, the Chancellor (Ming secret police, 1570s) |
| The Nullarbor Kin | Oceania | Cornelis Vos, the Wreck-Lord (VOC under-merchant, wrecked 1641) |

Tactical traits per line are in [tactical.md](tactical.md).

## How the houses grow (user)

Lore only: no rule in battle or on the geoscape depends on it.

* **Familiars** are ordinary people in a house's service, most of them
  expendable: food. **Thralls** are familiars who proved worth more alive
  than as food, kept on the house's blood (Thrall dependence).
* **The bite is necrotic**, like HIV: the virus kills slowly, over months
  or years, unless it's caught early or treated well. The Inquisition
  learned to treat it over the eight-hundred-year war, by practice (the
  knife, the cautery) long before anyone understood it; the OPV is the
  first to study it with modern science, and its medics carry the
  modern protocol.
* **Turning**: the convert drinks a little vampire blood, and then **the
  elder decides**. If the elder allows it, the virus stops killing and
  starts changing the body; if not, the convert dies of it as a bitten
  person does. How is unknown, like the scent of domination; the
  scientists' best guess is a molecule in the elder's sweat that acts on
  the provirus. Every convert has gone through a defiled
  **consolamentum**, the Cathar rite: ideology, not mechanism, and a red
  herring for anyone studying it.
* **Agnes turned every elder** (user), in person: Zahra on the salt road
  (c. 1340), Shen at Macau (c. 1577), Inés at Potosí (c. 1620: sold to her as a girl c. 1585 and raised as her daughter, she knew what Agnes was from childhood and agreed to turn only as an ageing woman, at about 45), Josiah
  and Vos at Amsterdam (1636, 1640). Each elder then turns their own
  house's vampires. The records show "a woman of the Languedoc" at each
  founding (Archives II); the Perfecti strain proves it was her.

## Campaign arc (from the user's book)

No target length: each act ends on events, not a date (user). Act I walks the
player through the introductory mechanics (research, workshops, intelligence,
a raid, a sample) and ends when Padova falls: after one of her dens is
burned, or on her own day at the latest.
Code: `sim/campaign/story.ts`, `GameState.story`.

**Act I: the prelude and the fall.** Padova hunts Agnes. The only objective
at the start is "Find and destroy Agnes of Toulouse"; the tissue sample
joins it once Vatican Archives I says why we need one. A small economy,
effectively a tutorial, closer to XCOM: Enemy Unknown than to the original
(user). Her dens and her lair are placed anew each campaign anywhere in her
homelands (her lair is a castle somewhere in Europe), so no region is the
right one to cover first. Scripted beats (`BEATS`, each plays once):

| When | Beat |
|---|---|
| Day 0 | "OPV's Standing Orders", the cardinal's overview: the war, why only her, and the breakthrough that gives us a chance at her. With guidance: speak to Dr. Lehmann and begin the archives |
| A day after the guidance's word on intelligence (day 5 without guidance) | **The cardinal's contact**: a low-tier source, a parishioner passed on by one of his friends in the parishes (who forward tips, good and bad: mind the analysts' confidence), placed near one of her nests (a random one, anywhere in Europe), a walk-in to meet with one operative. The first good meeting tells the nest |
| Day 10 | "Out of reach": every line in Europe converges on Agnes and the Serpenta Sigil, and there the trail ends (no "her name is Agnes" reveal) |
| Her tissue first home | "No small matter": the cardinal's worry that she will notice, and no more |

Nothing in Act I tells of the fall, when it comes, or where the Order would
go (user): the attack and Douala are a surprise.

**The advisors** (user). Padova's founding staff include its head of
research, **Dr. Anna Lehmann** (German), and its chief engineer, **Matteo
Conti** (Italian), heading its laboratory and workshops
(`ADVISORS`, `StaffMember.advisor`). They are ordinary staff: they can be let
go, walk out, or die with Padova. They speak in their own messages with
their portraits; their department's notices carry their pictures (the
laboratory, the workshop). An advisor who has left says nothing more. Later
plot messages about the science come from the advisor if they're still
with us, or else from the cardinal, in his own words ("the laboratory
reports...").

## Guidance (user)

The prelude's coaching, in role, from the cardinal and the two advisors,
but **guidance, never control**: nothing is locked and nothing waits on it.
The player turns it off at the start ("Cardinal's guidance" beside Begin the war, on by
default); the story beats above play either way. Code:
`sim/campaign/guidance.ts`.

* Each step is a message when the player reaches something hard to read:
  a screen opened for the first time (the advisor's word comes at once,
  over it), or a goal met. Some leave **secondary objectives**, ticked when
  done and dropped once the next step has come (or two days on).
* **Nudges**: a step in the chain plays when the one before is done, or a
  few days after it anyway, so a player who goes their own way isn't left
  waiting. At most one message every 12 hours, except a screen's.
* Their words name no buttons; the objectives' tooltips say where.

| Step | Who | Plays when | Objectives |
|---|---|---|---|
| The briefing | the cardinal | Day 0 | Research the Vatican Digital Archives |
| The laboratory | Dr. Lehmann | Research first opened (or 2 days on): the disciplines, a lead per project; "talk to Matteo Conti" | Research the archives |
| The workshops | Conti | Workshops first opened (or 2 days on): materials, money, a lead; conversions | Convert two H&K 416s to suppressed |
| Intelligence | the cardinal (he ran the Order's intelligence before his office) | The rifles begun (or 3 days on) | A source agent in France; a SIGINT station elsewhere in Europe (the British Isles or the Nordic countries) |
| Handle it quietly | the cardinal | One of her nests found: four operators in plain clothes; by day, thralls on guard but seen; by night, unseen but they're awake | |
| Reading a lead | the cardinal | The first lead a team could go to: confidence is a probability; develop or commit; a false raid in tactical kit costs | |
| Bring one back | Dr. Lehmann, or the cardinal | Archives I done: "Bring back a tissue sample using a biopsy kit, or a live specimen." Archives I unlocks the biopsy kit and containment together | Make a biopsy kit (then the sample objective above) |
| The first month's accounts | the cardinal | The first month-end: stipend, support, three months in debt | |
| Keeping it quiet | the cardinal | The first cover-up offered: secrecy, and what zero means | |

**The fall** is set by her dens (user, 2026-12-21): a raid won on one of
her dens brings the Sigil down on Padova **10 hours** later
(`DEN_TO_FALL_HOURS`, `denBurned`), whether or not anything came home from
it, so the player chooses the night. If none is, she attacks anyway on a
random day between **27 and 31** (`FALL_DAYS`: 28 January to 1 February), a
hard deadline. Either way she strikes **whoever is home**: an empty Padova
falls all the same, its staff lost with no one to hold the stairs and no jet
on the roof. Her tissue coming home only puts her on notice (`tissueHome`
posts the warning), and Analysis: Perfecti no longer brings her. Until
Padova falls no tissue can be sold: it is hers (`TISSUE_HELD`).

*Guard rails* (Act I can't be stretched): the clock starts at the den's
fall, not when its phones are unloaded, so keeping them aboard gains
nothing; a raid failed or aborted starts nothing; her day comes whatever
the state of Padova. *Openings left on purpose*: choosing the night inside
the window, building a base abroad and moving staff out before the raid
(so the refuge is ours, not Douala), and choosing who is home: defenders
buy the staff seats, an empty Padova keeps its operators and loses its
staff. **No floor** (user, 2026-12-21): a den found and burned in the
first week brings her then (about one seed in ten, by the campaign bot);
a player that fast can handle it.

**The escape** is the battle (user). Her tissue at Padova becomes **the
Perfecti Sample** (one item, `PERFECTI_SAMPLE`), lying in the laboratory:
an operator must pick it up and carry it onto the helipad. **It always gets
out** (user): left to the defenders, left behind in the battle, or with
every operator down, the staff carry it out (`theFall`). Only Padova's operators
fight. The way out is by the roof to the runway, where the jets wait: they take the living off: the operators first, then
the staff who made it up, so the longer the stairs hold, the more scientists
and engineers are kept; then each fills what's left of its hold from
Padova's stores, the dearest first (`sim/campaign/evacuation.ts`). The seats
are the jets' own, as their cabins are laid out (`fallSeats`).

**Getting out** (user). Every installation in Europe falls that night.
* **Every other base in Europe**: each jet at home takes its operators, then
  its staff, fills its hold from the base's stores, and waits at an airfield
  nearby for orders (fuel stations and local refuelling get it the rest of
  the way). With no jet at home, its staff are lost and its operators make
  their own way out.
* **Padova's jets** (all of them) take whoever reached the escape zone on
  the roof and wait at an emergency airfield near Padova for orders; they
  fly nowhere on their own (user).
* The Order's home after the fall (the **refuge**) is the nearest base
  abroad, or, with none, the Church's mission house in **Douala**, a bare
  cell made for the purpose, which the cardinal then tells of ("A safe
  house in Cameroon": temporary, never meant to be a headquarters, work to
  make it an operations hub). Everyone and every aircraft out of Europe
  belongs to it; those aboard a waiting jet have no bed (`unhoused`) and do
  no work until a jet sets them down at a base with beds free.
* **Jets land anywhere** (user). At a base with no hangar free a jet is that base's
  and waits at an airfield by it (`berthAt`) until a hangar is built or another jet
  leaves, then takes it; with no beds free, nobody aboard can get off.
  A waiting jet can be sold once those aboard are set down. Research is the Order's,
  not Padova's: the work and the other houses' samples go to the refuge.

The Perfecti Sample is the Order's for the rest of the war: it
studies as a Perfecti sample (the Perfecti strain), no workshop uses it
up, and it **can't be sold** (user): the Perfecti strain needs it. The
Montségur silencer and knife each use up another Perfecti sample, from the
nests and dens left in Europe.

**The other elders.** Once Analysis: Perfecti is done and Padova has
fallen, the cardinal names the five other elders: the Provirus needs a
sample of **every elder but Agnes**, held at one base and never used up
(user, 2026-12-19), and after it the Perfecti strain gives the Montségur
silencer and knife. A won lair always brings its
elder's sample home ([research.md](research.md)).

**The battle for Padova** is a doomed horde battle against Agnes's elites
([levels.md](levels.md), Defence), not one that can be won: the extraction
zone is on the roof, and each wave held gets more staff out before the
team escapes. Research progress is the Order's, not Padova's, so it
survives the fall; Padova's workshop orders and stores do not. Until the
battle is built it is auto-resolved (`holdPadova`, `sim/campaign/story.ts`):
the operators at home fight three growing waves in the auto-combat, a share
of the staff (in the jets' seats left by the operators) gets out for each wave held, the dead
are mourned and the living leave by the roof to the runway. Tuned to be a slaughter: one
wave held at most, now and then none. The random day comes from the seed
(`fallDay`); one of her dens burned sets `fallAt` to 10 hours on.

Every installation in Europe is lost; operatives in the field and aircraft in
the air survive. With no base abroad, the Church's mission house in Douala
becomes a cell (a few rooms, 16 beds, one hangar, nothing else: no
laboratory, workshop or SIGINT; $60k a month), with rookies to make the
Order up to four operators. Bases already built abroad carry on and the
nearest is the refuge. Jets in the field make their own way there. Captives
held in Europe are lost without a word.

**Act II: the hostage years.** The Vatican is held hostage. The Order works
from the Douala cell and whatever the player built abroad. It opens on
the cardinal's **standing orders** (user, draft): "We have been dealt a
major setback. We lost Europe. For now. There are still five lesser
houses that are using people as food, and multiplying. We are
still duty-bound to protect the people from this ancient adversary. It is
imperative that you continue the OPV operations. We still have access to
some parts of Africa, North and South America, and Australia." No house is
named first. **Act II ends with the Perfecti strain** (every other elder's
sample for the Provirus, then the Perfecti Sample). Rules:
stipend at 20/35% by lesser sigils broken; Europe pays nothing; Agnes runs
no operations. **Secrecy 0 = Agnes exposes the Order**: open war, stipend
gone for good.

**The fronts** (user). The elders cooperate (mutual respect and help, not
intrigue): the lesser houses serve Agnes as three fronts, each a **head**
and a **lieutenant**. Each front hurts the Order **everywhere** while its
head lives, so every one is worth going after wherever it is, and killing a
head lifts its front's penalty (`sim/campaign/fronts.ts`; the numbers are
first guesses, to tune).

| Front | Head | Lieutenant | While the head lives | Once the head falls |
|---|---|---|---|---|
| Influence operations | Ashgrove (N. America) | Huaca (S. America) | Influence operations worldwide wear support down (−0.002 a day everywhere outside Europe, about −0.4 at rest); their spending in Europe is why it turned on the Vatican, held at −2 | The world settles back toward where it started; Europe does not: it stays where it is until a media campaign wins it back (or support agents get us in) |
| Logistics | Nullarbor, Vos (Oceania) | Sahel, Zahra (Africa) | They control the world's fuel: refuelling anywhere but our own airfields costs secrecy (3), and the flight is traced: the jet's base may be raided for 15 days, by the house whose homeland it is in (3% a day; a raiding party of 4 thralls and a vampire, two waves fewer than an assault; the same follows an operator taken by a double) | Freedom of movement: our fuel stations cost half to run; refuelling elsewhere costs no secrecy (still $50,000) |
| Counterintelligence | Jade, Shen Wuyou (Asia) | none | Doubles among candidates and source leads ×2 (at most 80%); SIGINT and OSINT leads real a quarter less often (more false leads); each recruited source 0.2% a day to be found and killed | Intelligence works as it should |

* **A head is reached through its lieutenant, and its own network** (user,
  2026-12-20: every house is climbed, none handed over). Its own dens tell
  only the region of its lair; the lieutenant's lair, won, gives the rest.
  Both are needed, in either order ([intelligence.md](intelligence.md)).
* **Shen has no lieutenant** (user): his lair is found the ordinary way,
  by climbing his network, through all the doubles and false leads his own
  front makes.
* **Europe** is closed by support, not by a rule of its own: the fall
  leaves its regions below 0 (the influence front's doing), and no jet
  lands below 0 without a support agent ([geoscape.md](geoscape.md)). With
  Ashgrove dead it no longer sinks, but it doesn't recover on its own
  either (user): only a deliberate media campaign wins it back. Agnes runs no operations in
  Act II, so there is nothing there to strike until Act III, and without the
  silencer she can't be finished anyway.
* Every source the Order held in Europe is killed at the fall: named in the
  fall's report and the log, their files closed.
* **The fronts escalate** (user): each house that falls (a lieutenant
  too) makes every front still standing bite harder, the line's survivors
  grow bolder (+0.25 to every penalty above per lesser house fallen).
  Counterintelligence is the exception (user, 2026-12-13): the Jade bite
  as hard at the end as at the fall, never harder. The natural order: the Americas first (their influence does
  the most harm in the long run), which hardens logistics and
  counterintelligence; then Africa and Australia, near and needed for the
  freedom to fly into Asia; Jade last, against counterintelligence at its
  worst; then Agnes. Open: tuning, and how hard each front bites by difficulty.

**Act III: the return.** Opens when the Perfecti strain is researched (user, 2026-12-19).
Europe stays denied: the Order gets in and out through support agents. Agnes
is on the ropes and fights dirty: her people are heavily armed, tough,
quick to use explosives, and raid our bases while the hunt goes on (user):
a raid on the base of an operator one of her doubles took (doubles still
work, at the ordinary rate once Shen is dead), and, once her lair is found
and not yet struck, assaults on any base of ours, however far. Her
lair, a castle somewhere in Europe, is found by climbing the Perfecti like
any other house's (den clues and lair intel from Act I are kept).
**Victory: Agnes's lair destroyed.** Agnes can't be kept down without the
Montségur silencer.

Bloodlines are destroyed by climbing their network to the lair and striking it ([intelligence.md](intelligence.md)). A
destroyed line's operations stop, its homelands gain support, and the
survivors grow 20% bolder.

## The cardinal

**Cardinal Ettore Valsecchi**, Prefect of the OPV, is the quest giver
(`public/assets/portraits/cardinal.jpg`). He signs the briefings, passes on the
Church's own leads (walk-ins, with a line of his; what our collection finds
comes under its channel instead: [intelligence.md](intelligence.md)), returns after the fall on "the reserve
channel", sends eight lore-only dispatches from Europe through Act II (every
12–20 days; silent if exposed), and closes the war at her castle.

Leads show their channel's scene: SIGINT the radio tower (`sigint.jpg`),
HUMINT the stairwell brush pass (`humint.jpg`), OSINT `osint.jpg`, news the
anchor (`newscast.jpg`); research and workshop notices `lab.jpg` and
`workshop.jpg`.

## Elders and chronicles

Data in `data/people.ts` (elders), `data/lore.ts` (chronicles) and
`data/archive.ts` (research write-ups).

**The Archive** (user) is where the lore is read: its own screen (key 7),
the section's files, nothing to act on. It holds:

* **Adversary**: the enemy's ranks as our teams have met them, a card
  each with a still of its figure and the ranges seen in battle
  ([tactical.md](tactical.md), The Adversary). Shown once any are met.
* **Houses**: a dossier per house, growing by one entry per page (a raid,
  snatch or questioning; `knowledgeOf`; nothing says what is still to
  come): history and the elder's name, then portrait and bio, methods
  today, a secret, and when the lair is found, where the elder sleeps
  (never a named city). Then where it split from the root once the Provirus is done, and the elder's
  words once the lair is found.
* **Research**: the full write-up of each lore topic done (research.md):
  the Archives, the Fournier register, the Perfecti strain, and the bite
  (Field medicine), familiars and thralls (Thrall dependence) and
  turning (the Provirus).
* **Dispatches**: the cardinal's from Europe, as they came.

**Elder bios** (user, 2026-12-15) read as an encyclopedia entry, not a
case card: three or four flowing paragraphs telling who the elder was,
how the woman of the Languedoc turned them, what they have done since,
and where they stand with her now (Agnes's last paragraph: the houses
defer to her, why unknown). The bios never name her as the one who
turned them; the Perfecti strain does. Lesser-known history gets a clause of
introduction ("Taghaza, in the desert north of Timbuktu").

Only what's been learned shows. The Intelligence screen keeps a house's
progress (the climb, the dens' take, the lair) and its weaknesses, with a
button to its dossier. Agnes's first two are known from the
start. Elders speak when their lair is found and appear when their line
dies; Agnes signs the fall and the exposure.

**Portraits**: 480×600 JPEG, quality 70, about 50 KB, cropped from renders.
Each elder has a `prompt` in `ELDERS`; use it with: "photorealistic
cinematic portrait, 2:3, half-length, dramatic low-key lighting, muted
palette, shallow depth of field, looking slightly past the camera".
