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
* **Refuelling Station**: a quiet airstrip, $200k, 5 days, $30k a month, one
  per region. Our aircraft route through them automatically
  (`sim/missions/routes.ts`), 2 hours a stop.

**Detection** is the intelligence section's work
([intelligence.md](intelligence.md)): analysts turn up leads where they are
pointed. Stations and agents are **collection**: rates add over sources
(`sigintRates` in `sim/core/commands.ts`: a station in the region 0.5, next door
0.015, a base's SIGINT centre as a station; `humintRates`: an informant
0.2), and decide how often a lead comes by SIGINT or HUMINT rather than
OSINT, which is mostly noise. Unfound operations still do their damage.

## Aircraft and flights

* Aircraft are **owned**: bought on the dark web ([economy.md](economy.md)),
  kept up by the month, sold for half in the base's Hangars. Padova starts
  with **two jets** (user: the helicopter's reach made it of little use).
* **Business jet** (the business-jet model; the C-17 went, user: an airlifter for 100 is not subtle): $1.5M, $80k a month, 12
  seats, reach 2,600 nm (3,600 with tanks), noise 0.5 (the old helicopter's, user). Flies a team in any
  posture, waits at an airfield, never at risk, and brings home what the
  team took: bodies, captives, and (on the battlescape, after a win) every
  crate left on the map.
* **Commercial** (the one hired flight; the charter went, user): anywhere
  from any base, 2 operatives, civilian and unarmed (profile 0), 380 kn, 6 h
  prep, a ticket each ($2,500 + $3.5/nm each way), noise 0.2. No bodies, no
  captives; on the battlescape only what the team carries out counts. A team
  lost on an airline is a sunk cost.
* A base fields as many teams as its aircraft and seats allow (about 6 when
  fully built out).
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
ignored real ones complete and cost support.

* Lead kinds: capture and interrogate, volunteer source, double agent (an
  ambush posing as a source), surveillance, recovery, rescue (often a
  parish's tip: someone missing the police won't look for), feeding (a
  feeding party gathering: intel, or a parish asking for security).
* **Dispatch** (`sim/missions/missions.ts`): the player picks operatives and aircraft;
  what the team carries sets its profile and posture (civilian, plainclothes,
  tactical; [inventory.md](inventory.md), Profile). Travel costs no secrecy:
  only being seen at the site does.
  Several aircraft can fly together; teams from several bases can join one
  objective (wait for each other, start any time, no reinforcements).
* **Lead notices** show where a lead came from: SIGINT and OSINT their own
  pictures (an OSINT lead is the section's product alone, no cardinal), the
  newscast for the news, the **HUMINT card only for what our sources give
  us** (an informant's lead, a meeting or debrief, an agent's call); a
  parish's walk-in comes from the cardinal, with his portrait (user).
* **On arrival** the player makes one short decision (2–4 plays per kind,
  some taking hours, such as a stakeout or waiting for daylight). Odds shown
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
  seize the bloodline's money (nest ~$100k, den ~$200k, lair ~$1.75M; half
  for a team that came by airline), and can take captives and remains. (A haven is a
  skirmish size only.)

## Operatives

* Recruits come from a monthly pool of 6. Origin is weighted by support² ×
  Catholic presence × OPV presence, names from ~25 Catholic name cultures
  (`data/names.ts`). Brothers and sisters both serve.
* **Founding team is 4** so the player fills it to their own style.
* **People are one model** (`sim/people/personnel.ts`, `data/aptitudes.ts`): every
  role (operators, scientists, engineers, analysts) has four aptitudes,
  rolled 40–60 from one monthly pool, the same no-duds-no-prodigies reroll
  (3+ of 4 in the bottom or top quarter), capped at 100, hired and let go
  the same way. A person keeps a name, a culture (where the name is from)
  and whether they're a woman; not where they were born.
* Operators' aptitudes: Combat, Tradecraft, Insight, Faith, grown by the
  jobs that use them. **Vitality** (HP) is separate: rolled 30–50, it
  doesn't grow with experience, only through research and kit.
* **HP is Vitality.** Wounds heal 6 a day (9 with field medicine). Wounded
  operatives can be sent and fight with what they have; default teams and bots
  pick only the fit.
* Upkeep, not salary (vows of poverty), by aptitude like everyone's pay
  ([base.md](base.md)).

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
    mostly feedings (75%; recruitment 15%, infiltration 10%).
  * **Everything is on the news**: each operation is a lead at once, by the
    news channel ("On the news", the newscast picture), nobody has to find
    it. No sources and no traps: rescues, feedings and recoveries mostly.
  * Each one we can't reach is an operation we knew of and let run: 2.5×
    its support damage and a pledge cut. Spread too thin costs money.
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
humans see in night battles ([tactical.md](tactical.md)).
Hourly,
daily and month-end ticks (`sim/core/clock.ts`); events pause the clock.
