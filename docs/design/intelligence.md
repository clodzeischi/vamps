# Intelligence: the houses' networks, analysts, the hunt

Built (`sim/intel/networks.ts`, `sim/intel/intel.ts`) except "Later".
Intelligence drives missions: **find** a sign of activity, **fix** it into
a place to act on, **finish** it (the raid), **exploit** the site, and
climb to the next one. There is no intel meter: a lair is found by
climbing to it.

## The networks

Each of the six houses has a real network from the campaign seed: **the
lair** (the elder; Agnes's is a castle somewhere in Europe, other lairs a great city of the
homelands), **3 dens** in different homeland regions, **2–4 nests** under
each. A site's details are generated the first time the player touches it.

Sites run the houses' **operations** (feeding, recruitment, infiltration):
from a nest mostly, a den sometimes, the lair only when nothing else is
left: in the site's own region 60%, a neighbouring homeland region 30%,
anywhere in the homelands 10% (user), so what we miss shows on the activity
map near the site that ran it. A feeding is not found but always heard of,
hours ahead, sooner with better collection there
([geoscape.md](geoscape.md), Feedings are alarms). (Personnel by role, hunters,
couriers and the rest, aren't modelled; operations stand in for them.)

## The section

**Analysts** are staff working in a base's **fusion centre** (10 a room), with aptitudes OSINT, HUMINT,
SIGINT and CI, each working at their own skill on the task ([base.md](base.md)). Padova starts with 2; they die with it at the fall.
Analysts at every base work as **one section** for the Order, like
research, through a **queue of tasks** (user; `sim/intel/section.ts`):

* **Strictly top first.** The whole section works the top task it can; a
  task with nothing to work on today (no unfound activity in its scope, a
  dormant or destroyed house) passes the effort down. The player drags tasks
  to reorder them. Finite tasks leave the queue when done; targeting is
  open-ended, so new finite tasks go in above it.
* **Targeting** a house (its own activity across its homelands) or a region
  (anything there): points turn up leads on operations in scope that have
  none yet; where nothing is going on, nothing turns up.
* **Source development**, a source requirement (a kind of agent in a region, [covert.md](covert.md)):
  two candidates and it is done.
* **Specialist search** (user): a role and one of its aptitudes ("a
  scientist strong in Biology"), every role, operatives too; OSINT with
  some CI (records and publications, not HUMINT, which is for running
  agents). Two people, each a file posted as found: the aptitude asked for
  65–75, lifted up to +10 by the section's OSINT over 50, the rest rolled
  as anyone's (an operative's Vitality too). An operative takes twice the
  section's work of a lay specialist. They join the Hiring tab's
  candidates, marked Found, at the usual fee and pay, and wait 60 days,
  through the monthly turnover (`sim/people/talent.ts`).
* **Investigating** a lead (from the lead's panel: "develop" is the same
  thing): each piece of evidence says "for" or "against", more reliably by
  discipline and with the section's CI. Its text fits what the lead is about
  (a person to take, a source, a site, material, someone held, a hunt), never
  another kind's story. A piece for the case may turn up a
  **follow-up lead** on the same case. Done when nothing more can be learned.

**What each aptitude does.** Each kind of task has weights, like a
project's requirement: they set its pace from every analyst's skill on
them (`TASK_SKILLS`), so a CI expert speeds investigations. The section's
CI for weighing evidence is its analysts' average. Targeting:
OSINT and SIGINT, then HUMINT, a little CI. Sources: HUMINT, then CI and
OSINT. Investigating: CI, then the three disciplines. Beyond pace, the
disciplines decide what collection turns up (targeting, evidence), CI
weighs evidence and **vets candidates** (CI 100 halves the doubles among
them, CI 0 adds half again).

**Collection** sets the discipline a lead comes by: OSINT anywhere (crude),
SIGINT from a station in the region, HUMINT from agents there
([covert.md](covert.md)). Real share by discipline: OSINT 30%, HUMINT 55%,
SIGINT 75%, volunteers 60%. Each piece of evidence is right this often
(before CI): OSINT 60%, HUMINT 65%, SIGINT 80% (user: a station's
intercepts settle a case; open sources barely move it). Stations don't pass leads on their own; volunteers
come forward, and a high-tier source agent reports operations near them
([covert.md](covert.md)).
A lead's story fits the channel it came by (only SIGINT says "intercepts";
a priest passing it on is HUMINT or a walk-in). Who sends it (user): what
our own collection finds comes under its channel (SIGINT, HUMINT, OSINT, On
the news), with no sender; only the Church's leads, walk-ins a parish passes
up, and the story come from Cardinal Valsecchi.

## Leads: true or false

A lead is a sign of a real site or of nothing. **False leads are noise**,
never planted: the houses don't run disinformation. Working a false one
turns up what isn't there; the game never says "false".

* **Confidence** ("Confidence estimate") is the honest posterior from the evidence held:
  a lead at 90% is wrong one time in ten (tested for calibration).
* **Discard**, **develop** (fix it), or **commit** (raid it) when the
  player decides.
* **Sites move**: a known nest or den has a daily chance to pack up
  (higher the more houses destroyed), and fixing a real lead risks it
  noticing; the case goes cold, clues already found are kept. A lair never
  moves.
* **Raiding a false lead**: nothing there; in tactical kit the region's
  support and secrecy fall, in plainclothes no cost. (A civilian battle
  map for it isn't built.)

## Climbing

Clues pool **per house**:

* A nest burned (exploited), a snatch, a captive questioned, a turned
  thrall, HUMINT bait, a source agent's debriefs once its den tree's nests
  are known ([covert.md](covert.md), Sources): **den clues**. Every 2 reveal a den as a strong
  lead.
* **The lair** (user): whoever runs a den knows where the elder sleeps.
  Burning a den isn't enough; what the team brings out of it is. A
  **vampire taken alive** there ([tactical.md](tactical.md), Taking them
  alive) is **interrogated** as a detainee ([covert.md](covert.md),
  Detainees: sessions of about 12 hours, from its file in Sources), or its
  **phones and laptops** are exploited (**DOMEX**: from their owner's file
  in Intelligence, Sources, [covert.md](covert.md); Houses shows where it
  stands): an operator at the base, Tradecraft, 56 hours
  for an operator of 50 (about 40 for one of 70), 24 to 112; shown in the
  Under way list; the devices are used up.
* **One den** pinpoints it (user, 2026-12-20: every house climbed, 2 nests
  → den → lair): "We have a high-confidence grid for the lair... better to
  raid as soon as possible: they are on high alert." A den won always
  gives up its **phones and laptops**, so DOMEX alone will do; its master
  taken alive is the quicker road. A second den knows no more. A house left
  without dens before its lair is pinpointed (and with nothing from a den
  still to exploit) sets up a new den, with nests under it, in its homelands.
* **Clues from anywhere**: a vampire or thrall taken on any other mission (a
  rescue, a feeding) and broken gives a den clue, as a nest's does; a
  thrall turned and sent back always points to a den
  ([covert.md](covert.md), Detainees).
* Killing the elder destroys the house.
* A failed raid moves a nest or den out of sight (a den loses a clue); a
  lair holds.
* A chronicle page per site burned, snatch or questioning, and per den's
  intel; the last when the lair is found. Read in the Archive (story.md).

**A found lair strikes first** (user): from 7 days after it's found, the
house rolls each day, 10% (20% in open war), to assault one of our bases in
reach (a player who waits ten days more almost surely has guests): a defence battle, or left to the
defenders ([levels.md](levels.md), Defence); held or lost, the house waits
before trying again. Lose and the base is lost.

**A head's lair needs its lieutenant too** (user; [story.md](story.md),
the fronts): its own den gives the region ("somewhere in X... Only the
lieutenant knows the rest"), the lieutenant's lair won gives the rest, in
either order; neither alone finds it. Shen, with no lieutenant, is found the
ordinary way.

**A house that takes one of ours** (user): an operator taken by a house (a
double's trap, a capture) is made to talk, so for **15 days** that house may
assault the base the operator came from, its lair found or not, at the
found-lair rate (`exposures`, `sim/campaign/fronts.ts`). A flight traced by the
logistics front does the same.

**Agnes**: in Act I the laboratory's work on a Perfecti sample brings the
assault on Padova (the fall, [story.md](story.md)); if it never gets far
enough, she attacks anyway around day 60–75. Her network goes quiet in Act II and reopens in Act III,
the den clues and lair intel kept.

A house takes about 4 raids (2 nests, a den, the lair; fewer with snatches,
sources and turned thralls); Act III needs all five lesser houses destroyed
(the Provirus takes every lesser elder's sample: about 20 raids), then her castle, with
feedings and rescues between.

**UI**: the Intelligence screen's Section tab, laid out like the other work screens (ui.md,
Structure): on the left the tasking form (Targeting or Source development as
a two-way switch, then its choices one to a row: a house or region; or the
kind of source as three chips and the region) and the open leads by
confidence as cards (name and **Investigate**, then channel, confidence,
evidence, time left); on the right the analysts (what each aptitude does in the tooltip), the queue,
numbered and draggable, each task's status, progress and what it leans on against the team) and Houses tab (the climb
as segmented bars, what its dens gave up with an operator to put on it,
what we know). The 3 → 2 → 1 of nests, dens and the lair is masked (user):
no counts anywhere, and every text in the intel register ("We're getting
close. We suspect there is a lieutenant at the den who is in contact with
the house's elder. We have to capture him alive, or at least get our hands
on his communication devices."); no text names a screen or a stat.

## Research

The section has no tree of its own; science improves it for good
([research.md](research.md)): SIGINT centre level 2, more follow-ups,
leads more often real, stronger SIGINT evidence, CI +10, feeding
operations easier to find, HUMINT leads from relatives, tagged thralls,
discipline boosts. Research never gives intel points. Interrogation as an
operator's job covers a den's vampire and the lair (above); anything more is
paused until designed.

## Later

* **Closed countries**, worked from outside: OSINT anywhere; Jade's
  network reaching Japan, Korea, Taiwan and the diaspora reveals sites in
  China; a courier's number as a SIGINT **selector**; the **underground
  Church** as a HUMINT network, at real risk to its people.
* **Expeditionary operations** (in on airlines, kit bought locally, safe
  houses); finishing in a closed country (tip off an official, a proxy).
* Phones and laptops from nests and elsewhere as loot that gives leads
  (dens' are built); HUMINT agent levels; concordats.
* **Not in the game**: INTERPOL, money trails, offender profiling.

## Open questions

* **Rates** (how often activity is seen, how fast sites move): set with
  `npm run batch`. The campaign bot burns about 2 sites a year and finds
  no lair; it doesn't climb on purpose yet. Needs a human playtest.
* The strict queue: in a 120-game batch the campaign bot found its first
  lair in 42% of games against 55% with the old side-by-side Find and Fix
  (investigating now pauses targeting). Watch it in playtests.
