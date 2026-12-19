# Bases: staff, research and engineering, the building, cargo, equipment

## Staff

Code: `sim/base/science.ts`, `sim/base/engineering.ts`,
`sim/people/aptitudes.ts`.

* **Staff** are named lay people: scientists (a lab, 10 a room), engineers
  (a workshop, 10) and analysts (a fusion centre, 10;
  [intelligence.md](intelligence.md)). A monthly pool of 6 candidates of
  each, aptitudes shown; $20k vetting, then a salary. Padova starts with two
  of each. A stronger hire is found by tasking the section with a
  specialist search ([intelligence.md](intelligence.md)). **Staff work only in their room**: in transit, or at a base
  whose lab (workshop, fusion centre) isn't built, they do nothing, and
  the queue they'd work waits ("no staff": paused, said why).
* **Four aptitudes each**, rolled 40–60 (a candidate too weak or strong
  all round is rerolled), growing with the work that uses them (about +1
  a week to 75, one every three weeks after, capped at 100; 10% faster in a Brutal
  campaign).
  * Scientists: Biology, Psychology, Physics, Humanities.
  * Engineers: Ballistics, Avionics, Electronics, Chemistry.
  * Analysts: OSINT, HUMINT, SIGINT, CI.
* **Pay follows aptitude**, for everyone: $20k a month at 50, in
  proportion to the mean (`monthlyPay`). A cheap, mediocre hire is a real
  choice.
* **No leads**: everyone works at their own skill on the job (its weights
  over their aptitudes); nobody is named to lead (user, 2026-12-07: a
  choice with one right answer is a chore). Hiring strong specialists in
  what the work needs is the lever.
* No breakthroughs or luck: the right people make the work go faster.
* **Personnel** lists everyone at a base (aptitudes, pay, status, Let go).

## Research

* **One queue for the Order** (Phoenix Point style): every scientist works
  the top topic; drag to reorder, progress kept. Points a day per
  scientist `1.5 × skill / 50` (skill: the topic's weights over the
  aptitudes), times their lab's synergy.
* **Material** (a sample or a captive) must be at a base with a lab
  and a scientist; a topic waiting for it steps aside.
* Research costs no money and no materials. What's learned is known
  everywhere. The tree: [research.md](research.md).

## Engineering

* **A queue per base**: every engineer works the top job, drag to reorder.
  **Orders have a quantity** ("12 of these"), delivered unit by unit:
  researched items to the base's armoury, goods to stores, jobs on an
  aircraft (fuel tanks) to it. A job waiting on something (no free hangar)
  steps aside.
* **Engineers work by the hour** (user): a job shorter than a day fills its
  bar as it goes. Their aptitudes grow once a day. Ammunition waits for the
  research its gun needs (no bolts before the crossbow).
* **Materials are drawn as the work is done**, times the team's
  **waste**: an expert team uses less (×0.75 at 100, ×1.25 at the bottom).
  No money, no work that day. Abandoning loses the unit under way.
* Each item's requirement is weights over the engineers' aptitudes (a
  magazine: Ballistics; a jet: Avionics 0.6, Electronics 0.4). A
  lead is chosen for the whole requirement: an all-rounder can beat the
  best specialist.
* The workshop never says goods can be sold; the dark web's Sell tab is
  for the player to find.
* **Every item with a price can be made**, and some are **made from
  another** (a suppressed rifle from a rifle), taken from the armoury when
  ordered and given back if the order is cut. Materials, work and the list
  of feeders: [economy.md](economy.md), Arms dealing.

## The workshop screen

`base/Workshop.tsx`, laid out like the other work screens (ui.md,
Structure): the base's engineers across the top; the catalogue on the left, by shelf (the item groups of `data/itemGroups.ts`, then Aircraft,
Upgrades), each job with what it leans on and its specification in its
tooltip; on the right the queue (drag to reprioritise, change how many,
abandon), then the **work order**, worked like the dark web's cart (how
many of each; materials at today's team, feeders, storage space, days
after the queue) and **Queue the order**, which queues it all or none
(`queueWorkOrder`). Narrow (a smaller screen), one column: the queue and
the order over the catalogue.

## The research screen

`ResearchScreen.tsx`: the Order's research.

* **Laid out like the other work screens** (ui.md, Structure): on
  the left Available (days at today's staff, what it
  leans on) and Complete; on the right the scientists, the queue (top first, drag to
  reprioritise; days left or what holds it up), then the chosen project.
  No arrow buttons anywhere.
* **The detail is a report**, one sheet: file line, name, material,
  numbered sections. Over it a summary line: what it leans on against the
  team, the days, and **Queue**.
* **Proposals only hint** at what a topic gives, never what it opens. Once
  done, **Findings** (the hard-science world-building) and **Outcome**
  (the effect, plainly). Work orders say what they deliver up front.
* **Classification** (every file, one banner look: ui.md, "Files"):
  `RESTRICTED` grey (nothing in it says what the enemy is; the default),
  `CDF ONLY` red (vampire specifics, the Church's internal business), `OPV
  ONLY` yellow (highly sensitive: HUMINT sources, SIGINT traffic,
  targeting). A file carries the **highest marking of its paragraphs**, and
  each paragraph its own portion mark.
* **Release** (research.md, "Classification and release"): a topic whose
  science has a civil use carries one more paragraph, **Release (R)**,
  under a CDF banner: the same work written with every trace of the enemy
  taken out. That paragraph, and only it, is what a buyer gets
  ([economy.md](economy.md)). No file is ever sold whole.
* **Done**: a short notice only ("New item available in the workshop",
  "New research available"); the findings are read in the research screen.

## Captives

* **Containment** (3 cells, $40k a month full or empty; built once
  Vatican Archives I is done, with the biopsy kit). Capture leads
  and won strikes bring thralls or vampires (taken from torpor).
* Each captive is a **detainee** with a file in Intelligence, Sources
  ([covert.md](covert.md), Detainees): interrogated there, a thrall turned
  and sent back, released; a vampire destroyed (a tissue sample to the
  stores first, so taking one alive never costs the sample; the body is
  burned).
* There are no bodies to keep (user): the dead are sampled (a biopsy kit)
  or burned where they lie. Tissue is only ever a sample.

## The building

An **office building** (`sim/base/building.ts`): the Order hides in plain
sight.

* 3 × 3 × 3: a basement and two floors, the core (lift, stairs) in the
  middle, so each floor is a ring of 8; the ground floor's front middle is
  the lobby and its back middle the **security hall** (user: the back
  door; `HALLS`), neither buildable: **22 buildable rooms**. A save with a
  room on the security hall's tile has it moved on load (`clearHalls`). Unbuilt rooms are ordinary
  offices. **Hangars** stand beside it, one aircraft each, **two at most** a base
  (user, 2026-12-07).
* **Synergy**: same-kind rooms in a line of 3 (along a side or stacked)
  +20% each, a pair +10%; the best grouping solved exactly. It speeds
  labs, workshops, fusion centres, containment and quarters.
* **Rooms**: quarters (8 beds; everyone at a base keeps one, hiring needs
  one free), lab, workshop, fusion centre, containment, SIGINT centre
  (listens like a station; level 2 after research), storage (the armoury,
  and where shipments go; see Storage), the training
  rooms and the researched rooms ([research.md](research.md)).
* **Storage** (`sim/base/storage.ts`): each room holds 300 cells. Kit takes
  its inventory cells (rounds by the full stack); what an
  operative carries doesn't count. Nothing is bought, couriered or ferried
  into a full store, and a finished workshop job waits on the bench. What teams carry home and kit
  taken off an operative always go in. The Stores tile shows the fill, and
  everything held there in a grid, one stack a kind with its count (tissue
  samples too, each tagged with its house, and E for an elder, F for a feral).
* **Training rooms**, one of each a base: each whole week (168 hours in a
  row) an operative spends at home gives +1 in its aptitude, up to 70; any
  hour away restarts the week. Tradecraft academy, Battle academy, Chapel
  (Faith, after Pastoral theology).
* **A room's card** (the build button's tooltip; `roomTip`): the same rows
  for every room, cost, build time and **Monthly** (its upkeep or running
  cost; $0 shown, not left out), then what it gives. A built room's panel
  shows its Monthly too (user).
* Clearing a room refunds nothing and is blocked while in use.
* **Padova starts** with storage and a fusion centre in the basement, a
  SIGINT centre upstairs, quarters, lab and workshop.
* **On the battlescape** (a defence): the building as built, from its
  room templates, lines of a kind one long room ([levels.md](levels.md),
  Defence).
* **Not built**: the 3D cutaway view (ASSET_LIST.md).

## People, aircraft and cargo

`sim/base/transfers.ts`, `sim/base/load.ts`, Phoenix Point style.

* **Seats and a hold** (user, 2026-12-06: the hold signals its room the way
  a backpack does; 2026-12-07: seats convert): a jet has **16 seats**, one a
  person, captives too. Any seat can be taken out for cargo space, a 4 × 6
  block of the **hold** each, which is one grid 4 cells a seat wide: 16 seats
  and no hold, or 6 seats and a 40 × 6 hold. A new jet has 12 seats and a
  16 × 6 hold. Seats come out or go back only **in its hangar**: a free
  seat out, or a seat back where the hold has 4 empty columns. Kit lies in the hold at its
  inventory size, rounds by the stack (500 rounds of 9 mm are four cells);
  tissue samples ride in their cold box and take no room; the cold box is
  drawn under the hold (on the jet's sheet and in the kit window), always,
  and a sample dragged to it or to the hold goes in. **Each crate
  lies where the player put it** (user, 2026-12-07): dropped on a cell,
  dragged within the hold, kept through loading and refits; what comes
  aboard without a place (loot, an armoury double-click) fills the first
  gap. What's shown is what's checked.
* **Hangars** (user, 2026-12-07): a **tab a jet**, its callsign over its
  state (green in the hangar, blue in the air, amber on the ground
  elsewhere). The tab holds all of the jet: callsign (Rename), Sell; its
  facts as labels over values (type, fuel, speed, upkeep, passengers,
  cargo); then the **cabin** (two columns of seats, as tall as the hold;
  seats taken out show as cargo) and the **hold** level with it, and between
  them **Seat → cargo** and **← Cargo to seat**. Seat to cargo needs a free
  seat; cargo to seat needs 4 empty columns anywhere in the hold, as the
  player laid it: the rightmost empty ones go and what lies beyond them
  closes up. Under the tabs, apart, **At (base)**: people and captives to
  click aboard, and the armoury, dragged to and from the hold (double-click:
  all of a kind). Each change is checked and made at once; no Load button.
  Someone aboard one jet isn't in the pool for another (user): they get off
  the first jet before boarding a second (dispatch still moves a crew).
* An aircraft is loaded at its base and flies anywhere
  ([geoscape.md](geoscape.md), Aircraft); landing at any base of ours,
  captives (to the cells), seized devices (DOMEX), tissue samples (the lab)
  and staff get off, and operatives stay aboard as crew. **The kit stays
  in the hold** (user), where it lies, for the next mission: it comes off
  only when dragged to the armoury, and a jet is sold only with its hold
  empty. The receiving base needs cells for the captives. A jet lands at any
  base: with no hangar free it waits at an airfield by it and takes one
  when one frees or is built; people step off only while beds are free.
  **Airline transfers** move people ($3,000 a head). **Courier**: what may cross a
  border in a parcel (rounds, trauma kits, samples; no weapons or armour),
  laid out as a table (item, held, send), counted by − and +, with ±10 or
  ±100 beside them for a stock past 10 or 100; their places stay empty
  for a smaller stock so every row's buttons line up (user).
* Loot goes into the hold of the aircraft on site where it fits, dearest
  first; the rest stays behind. Captives take seats. With several aircraft,
  the **Haul** window shares captives between them; one that doesn't fit
  is let go (a vampire destroyed).
* Artifacts are an Order-wide stock. No pilots; losing an
  aircraft loses everything aboard.

## Equipment

`data/equipment.ts`, `sim/people/equipment.ts`. Bought on the dark web
([economy.md](economy.md)), shipped to a base with storage in 40 hours;
researched items are made.

* Each operative has **one loadout**, a grid (hand, armour, head, two
  pockets, backpack; [inventory.md](inventory.md)), and takes all of it.
  What they carry sets their **profile** and the team's posture
  ([inventory.md](inventory.md), Profile).
* Edited in the **kit window** (user, 2026-12-07: no Armoury screen):
  right-click an operative anywhere (Personnel, a jet's cabin or the people
  at the base in Hangars, a team being picked, a jet's crew on its card)
  and the battle's inventory window opens over what's open: the loadout
  over the stock (drawn like the ground in battle, a stack a kind), the
  profile as a segmented bar (green to 3, red beyond), each stock item's
  profile in its note. ◀ ▶ step through the group it was opened from
  (user): a jet's cabin, a team being picked for a mission; elsewhere the
  operatives where this one is (their team, their jet, or those at home);
  ✕ or Esc closes it. Every operative's tooltip ends "Right-click: kit".
* A recruit's standard issue: a pistol (loaded), 80 rounds of 9 mm ball, a soft vest. Gear
  travels and dies with the operative; consumables are used up.
