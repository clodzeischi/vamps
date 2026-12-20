# Geoscape: regions, installations, leads, missions, secrecy

## Regions

48 regions in `data/regions.json` (countries grouped, large ones split:
Russia by federal district, China N/S/W, USA by census region, Canada and
Australia E/W). `scripts/build-regions.mjs` rasterises Natural Earth into
`public/assets/regions.png` (pixel = region index) and
`data/regions.generated.json`; re-run it after editing `regions.json`. The
globe shader samples that map for borders, coverage, hover and the support
map. Neighbours share a border or a ≤160 km sea crossing
(`adjacency.generated.json`, `scripts/build-adjacency.mjs`).

**Support** is −5 (backs the vampires) to +5 (backs the OPV), fractional
inside, shown rounded. It settles slowly toward the region's start, so most
of the world stays neutral and only pushed regions turn. Bloodline media and
ignored operations push it down; our results, media campaigns and influence agents
push it up.

| Support | Installations there |
|---|---|
| +5 | no running costs |
| +3, +4 | running costs −50% |
| +1, +2 | normal; building allowed |
| 0 | +50%; no building |
| −1, −2 | +100%, monthly warning |
| −3 or lower | **evicted** (a base gets a month's warning) |

A lost base (evicted, or taken in an assault) sends its operatives and its teams
in the field to the nearest other base. Its staff, stores and any aircraft
on the ground are lost (`loseBase`, `sim/people/personnel.ts`).

## Installations

All are support-gated, built by picking the kind and clicking the globe; the
name is suggested from the nearest town (`places.generated.json`) and
editable.

* **Operational Base**: troops, aircraft, labs, quarters (see
  [base.md](base.md)). The player starts with **Base Padova**. $1.5M, 14
  days, $150k a month (halved again at +3).
* **SIGINT Station**: no troops; $300k, 6 days, $80k a month. The player starts with none: Base
  Padova's SIGINT centre listens to Italy.
* **Refuelling Station**: a quiet airstrip, $200k, 5 days, $30k a month, as
  many per region as we like (a base and a SIGINT station are one per
  region): an airstrip's worth is where it is, not which region it's in. Our aircraft route through them automatically
  (`sim/missions/routes.ts`), 2 hours a stop.

**Selling** (user): a SIGINT or refuelling station sells from its panel
for half its build cost, and its running costs stop. Not while a jet is on
the ground there or a flight still stops there. Bases aren't sold
(`sellInstallation`, `sim/core/commands.ts`).

**Detection** is the intelligence section's work
([intelligence.md](intelligence.md)): analysts turn up leads where they are
pointed. Stations and agents are **collection**: rates add over sources
(`sigintRates` in `sim/core/commands.ts`: a station in the region 0.6, next door
a third of that (user), a base's SIGINT centre as a station; `humintRates`: a source agent
0.2), and decide how often a lead comes by SIGINT or HUMINT rather than
OSINT, which is mostly noise. Unfound operations still do their damage.

## Aircraft and flights

* Aircraft are **owned**: bought on the dark web ([economy.md](economy.md)),
  kept up by the month, sold for half in the base's Hangars. Padova starts
  with **two jets** (user: the helicopter's reach made it of little use).
* **Business jet** (the business-jet model; the C-17 went, user: an airlifter for 100 is not subtle): $1.5M, $80k a month, 12
  seats, reach 2,600 nm (3,600 with tanks), noise 0.5 (the old helicopter's, user).
* **Giving orders** (Phoenix Point; ui.md, Aircraft): select a jet (the
  roster on the globe, or the place it stands at opened out), then
  **right-click** (or Ctrl-click) a destination and pick **Go to**; the
  flight plan confirms it.
* **Aircraft are units** (after Phoenix Point; `sim/missions/flight.ts`). Each
  has a home base, a place (a base, a fuel station, a target, or a civil
  airfield), fuel in nm, and people and cargo **aboard**. Its order is
  a destination: a lead or a site (a strike), a base of ours (a transfer:
  it lands, refuels, and that base becomes its home), a fuel station, or any
  land clicked on the globe (an airfield). Flights are routed through our
  bases and stations when one hop is too far. Orders can change in the air;
  the unflown part of a flight is refunded. After a mission the jet waits on
  site with its team, so missions chain.
* **A jet's roster is an assignment** (user, after Phoenix Point): when it
  leaves its base, whoever on it is free goes; anyone busy elsewhere (a
  source meeting, questioning, DOMEX) stays behind and steps off its roster.
  The flight screen leaves them unticked.
* **No landing where support is below 0** (user): a jet can't set down in
  a region at −1 or lower (a target, an airfield, a refuel) without a
  support agent there (a stealth jet is held back: it would make
  support agents pointless). Our own bases and
  stations stay open to their jets. At the start that closes the three
  Chinas, Arabia and Iran & Afghanistan; the houses' media push more below
  0 as the war goes on, which is what media campaigns hold back
  (`accessBlocker`, `sim/intel/humint.ts`).
* **Cost**: $20/nm, charged when the flight is ordered. **Fuel**: tanks fill
  at our bases and stations. Two **rings** follow the selected aircraft and
  shrink as it flies: how far it can go, and how far it can go and still
  reach a refuel point. A jet past the inner ring can **refuel locally**
  ($50,000, −1 secrecy).
* **Seats and hold** are loaded at the aircraft's base, on its sheet in
  Hangars ([base.md](base.md)): people and captives 1 seat each, of 16;
  seats taken out in the hangar give the **hold**, 4 × 6 cells a seat
  (a new jet: 12 seats, 16 × 6), where each item takes its
  inventory size and rounds go by the stack. Away from base, seats and
  hold can't change and nothing is loaded, but **what's in the hold can be
  rearranged** (to make room for a swap of an operator's kit), except
  during the operation itself. Staff ride only to bases. A sedated **vampire captive dies 24 h after being taken**
  if not yet in a cell; a human keeps.
* **Airline** travel is admin only: staff and transfers between bases, and
  operators going to source meetings. No mission is flown by airline.
* No fatigue: a team is limited by its health and ammunition. Aboard an
  aircraft away from home the wounded don't heal, and rounds come only from
  the hold ([inventory.md](inventory.md)), unless the jet carries a
  **surgical module** (engineering after Combat surgery, $200k, one jet at a
  time, +$300k on its resale): then they heal at the base's rate, in the air
  and on the ground (user).
* **Every operative who travels is seen travelling** (user): an airliner
  carries those on a covert job (a source meeting, a cover-up) out at its
  start and home at its end, and people moving between bases by airline in
  the last hours before they land (`sim/missions/airline.ts`). It costs no
  time of its own: a job's days already hold the journey (each way at most a
  third of them), a transfer's days the wait for a seat. Within 250 nm of
  their base they drive, and nothing flies.

## Leads and missions

Bloodlines run **operations** (feeding, infiltration, harvest, PR, supply,
recruitment) in their homelands (`sim/intel/operations.ts`). Found ones become
**leads** with a lifetime, each real or noise with an honest confidence;
ignored real ones complete and cost support. Every operation that runs its
course, found or not, is logged afterwards for what it was ("There was a
Perfecti recruitment cell in Vicenza that we didn't catch in time. Support
in Veneto down."), never as something we knew of.

**Feedings are alarms** (user, 2026-12-20): the disruption in the player's
plans, and the quickest goodwill there is.

* **Rare and costly.** About one a house a month at the start (6% of its
  operations), busier as the months pass and houses fall. A feeding nobody
  stops costs 0.5 support in its region only (× the house's `pr` and the
  difficulty's pressure). Recruitment and infiltration run twice as often
  at half the cost, and also turn up the rescues and recoveries, so overall
  drain and lead flow are as before.
* **Always heard of.** Each is set for one night (21:00–01:00 local, a day
  or more out). It comes as a feeding lead `alarmHours` before it starts
  (`sim/intel/intel.ts`): 2 hours at least (the news, the emergency
  services), plus 12 for a SIGINT station on the region (a third of that
  next door), 6 for a high-tier source there, 3 for the section's OSINT
  (each scaled by the analysts' aptitude), ×1.25 with Chronobiology; 30 at
  most. Only the alarm finds it: targeting, volunteers and informants
  don't, and noise is never a feeding.
* **Within reach, it stops the clock.** A team must be on the ground by
  two hours after it starts (`FEEDING_LATE`). If an aircraft of ours,
  wherever it is and whatever it is doing, could get there by then, the
  alarm interrupts. If none could, it is a mark on the map and a line in
  the log ("Nothing of ours can get there in time"): it runs and costs its
  0.5, but isn't held against us (no pledge cut, no patron blame).
* **Stopped:** +0.6 support in the region and +0.3 in each region next
  door, less 0.1 for each of the town's people who died; the house goes
  hungry. **Lost**: the feeding runs, 0.5 as if unanswered, and secrecy −2.

* Lead kinds: capture and interrogate, volunteer source, double agent (an
  ambush posing as a source), surveillance, recovery, rescue (often a
  parish's tip: someone missing the police won't look for), feeding (a
  feeding party gathering: intel, or a parish asking for security).
* **Sending a team** (`sim/missions/flight.ts`, `dispatch.ts`): an aircraft
  flies there with whoever is aboard; what they carry sets profile and
  posture (civilian, plainclothes, tactical; [inventory.md](inventory.md),
  Profile). Travel costs no secrecy: only being seen at the site does. The
  clock keeps running: a team can land after the target has gone ("Too
  late"). Several aircraft can land at one target and go in together.
* **Lead notices** show where a lead came from: SIGINT and OSINT their own
  pictures (an OSINT lead is the section's product alone, no cardinal), the
  newscast for the news, the **HUMINT card only for what our sources give
  us** (a source agent's lead, a meeting or debrief, an agent's call); a
  parish's walk-in comes from the cardinal, with his portrait (user).
* **On arrival** the player sets the strike package (who of those aboard
  goes in) and makes one short decision (2–4 plays per kind; a stakeout or a
  follow takes hours). Plays never wait for an hour: they go in now, and the
  light now decides them (a strike by day meets most vampires in torpor and
  costs secrecy; by night all of them, with surprise from tradecraft; a
  rescue by day meets only thralls). Break-ins and holding a town are
  **after dark only**, shown closed by day. The window's **✕** (or Esc) is
  "not yet": the team holds on the ground while the clock runs (the player
  picks the hour), begins from its panel, and the target can go cold (user). Odds shown
  use only what the player can see, so a double never shows through them;
  its tells also appear as false alarms. The dispatch ("Begin mission?",
  "<operatives> arrived in <city>") shows how the team got in: a tactical
  team jumps from our jet in free fall; anyone else goes through passport
  control.
* Every house is a **network** of nests, dens and a lair
  ([intelligence.md](intelligence.md)); its operations are run from those
  sites. Leads produce a capture, a recruit, a den clue, or the **nest**
  behind them, which moves after 10–16 days. Den clues find **dens**, burned
  dens find the **lair**; dens and lairs never move, and a found lair
  strikes our bases.
* Strikes and ambushes open the battlescape (or auto-resolve). Won strikes
  seize the bloodline's money (nest ~$100k, den ~$200k, lair ~$1.75M), and can take captives. Any battle won by hand (a rescue, a lead that came to a fight) brings
  home whoever the team bound and carried out, as a strike does: every vampire
  and thrall taken, the vampires first, one seat and one free cell each; those
  there's no seat or cell for are let go (a vampire destroyed on site). Left to
  the team, a strike takes at most a vampire and a thrall. (A haven is a
  skirmish size only.)

## Operatives

* Recruits come from a monthly pool of 6. Origin is weighted by support² ×
  Catholic presence × OPV presence, names from ~25 Catholic name cultures
  (`data/names.ts`). Brothers and sisters both serve. Personnel's tabs:
  Current, Hiring, Memorial. The Hiring tab shows only the candidates: the weighting stays inside (user).
* **Founding team is 4** so the player fills it to their own style.
* **People are one model** (`sim/people/personnel.ts`, `data/aptitudes.ts`): every
  role (operators, scientists, engineers, analysts) has four aptitudes,
  rolled 40–60 from one monthly pool, the same no-duds-no-prodigies reroll
  (3+ of 4 in the bottom or top quarter), capped at 100, hired and let go
  the same way. A person keeps a name, a culture (where the name is from)
  and whether they're a woman; not where they were born.
* Operators' aptitudes: Combat, Tradecraft, Insight, Faith, grown by the
  jobs that use them (10% more in a Brutal campaign, the extra tenth as a
  chance of a whole point). **Vitality** (HP) is separate: rolled 30–50, it
  doesn't grow with experience, only through research and kit.
* **HP is Vitality.** Battle wounds carry over to the campaign; trauma
  kits left after a fight patch the worst; wounds heal 6 a day (9 with
  field medicine), but not aboard a jet away from home without a surgical
  module. Wounded
  operatives can be sent and fight with what they have; default teams and bots
  pick only the fit.
* Upkeep, not salary (vows of poverty), by aptitude like everyone's pay
  ([base.md](base.md)).
* **Ranks** (user, 2026-12-08; `data/ranks.ts`): recognition, no rules
  hang on them. An operative's aptitudes when they joined are kept
  (`enlisted`); the sum of what they've gained since earns the rank, after
  the Templars' Rule: Novice, Squire (+8), Sergeant (+18), Knight or Dame
  (+30), Gonfanonier (+44), Under-Marshal (+60), Commander (+80), Marshal
  (+105), Seneschal (+135). The steps widen: headless campaigns (bots, 30
  months) put a surviving operative near +42 after a year (a knight), one
  in ten near +95, the best near +170. Shown before the name on Personnel
  and the squad cards, with what's next in the tooltip; a debrief says
  "now a Knight". Saves from before ranks guess what they joined with as
  50 (or less where they're still below it).
* **The memorial** (user, 2026-12-08): Personnel's third tab, after Hiring;
  the Order's, every base. Everyone lost is remembered (`Fallen`, through
  `remember` in state.ts): operatives killed (with rank, missions, kills)
  or missing (a handler taken in a setup), and staff killed in an attack
  on a base or lost with one that falls or is raided (`markLost`, struck
  off by the next day). Plaques by year under the emblem, the latest first.

## Secrecy and open war

* One global **Secrecy** meter (a regional one defies common sense; local
  consequences come from the bloodline that was hit). Loud actions cost it;
  it recovers 0.1 a day; cover-ups restore it ([covert.md](covert.md)).
* **On the battlescape only witnesses cost secrecy** (user, 2026-12-05):
  each civilian who sees one of ours, by the profile they saw
  (`WITNESS_SECRECY`), and a civilian killed in a dud. The fight's own
  noise, and the plays' other losses, apply only when a fight is
  auto-resolved. Civilians are few at night (one in town, none in the
  country) and many by day (four and two: `civiliansAbout`, battle.ts).
  Travel to the site costs nothing.
* **Secrecy 0 forces open war, one-way.** In Act II it means exposure.
* **Open war** (user, 2026-11-29; `sim/intel/operations.ts`): it works
  both ways. The secrecy meter goes, so noise, jets, tactical kit, rocket
  launchers and blown doors cost nothing; cover-ups end. But the houses stop
  hiding, and the pressure comes from every side:
  * Every house runs its operations **twice as often** (`OPEN_WAR_TEMPO`),
    and feeds three times as often as that (9% of them).
  * **Everything is on the news**: each operation is a lead at once, by the
    news channel ("On the news", the newscast picture), nobody has to find
    it (a feeding at its alarm). No sources and no traps: rescues, captures
    and recoveries mostly.
  * Each one we can't reach is an operation we knew of and let run: 2.5×
    its support damage and a pledge cut (a feeding: its 0.5, and only if an
    aircraft could have reached it). Spread too thin costs money.
  * A found lair's assault on a base is twice as likely
    ([intelligence.md](intelligence.md)).
  * In Act II it comes with exposure: Agnes outs the Order, the Holy See
    disowns it ([story.md](story.md)).
* **Patrons** (user; `sim/economy/patrons.ts`): in open war (any act; in
  Act II it makes up for the stipend lost to exposure) the authorities of
  the region the houses' operations have bled worst (support lost 0.6 or
  more) offer cooperation at month end, one a month: "willing to increase
  monthly contributions and offer intelligence sharing in exchange for a
  guaranteed response to all vampire incidents." Purely on performance, no
  politics between patrons:
  * Taken: their contribution ×2; our results there move the pledge twice
    as much; each month (and on agreeing) their services hand over a nest
    or den in the region.
  * Each incident there we let run is a strike, each success takes one
    back; three and they end it. A declined or ended offer may come again
    after 90 days. The region panel shows the standing.
* Not built: the houses escalating as secrecy falls (before zero); open
  recruitment.
* Pacing target: a careful player stays hidden until about month 8, a
  reckless one breaks the Masquerade around month 4 (to measure).

## Time

Real time with pause and four intervals (10 min, 1 h, 6 h or 1 day per real
second), on a half dial
on the right edge of the screen: play/pause and the interval's + and − are
cut from one curved band (+ − don't start a paused clock); inside it the
date, time (UTC) and the moon's phase for the date. The moon
(`moonPhase`, `sim/core/time.ts`) sets how far
humans see in night battles ([tactical.md](tactical.md)). Night is fixed
hours, 19:00 to 06:00 local solar time, with no twilight (user). The arrival
orders and the flight plan show the local time there and its light (day or
night until when; at night the moon and how far we see).
Hourly,
daily and month-end ticks (`sim/core/clock.ts`); events pause the clock.
