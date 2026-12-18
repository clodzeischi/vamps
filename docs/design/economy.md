# Economy: funding, pledges, losing, the dark web

## Funding

Income = Vatican stipend (by difficulty; a share of it in Act II, see
[story.md](story.md)) + each region's contribution × its support × its
pledge. Levers: `regionalFunding` and `marketPrices` per difficulty
(`data/difficulty.ts`), `HOSTAGE_STIPEND` (`sim/campaign/story.ts`), `PLEDGE`
(`sim/economy/economy.ts`), `GOODS` (`sim/economy/market.ts`). Pinned by `sim/economy/market.test.ts`.

The books are kept in `GameState.ledger` (`sim/economy/ledger.ts`): every money,
support and secrecy change is noted, and month end closes the month.

**Budget targets** (user), measured in Act II in "working bases" (a base
abroad with six operators, a jet and a SIGINT station, about $430k a
month: base $150k, station $80k, six operators at $20k, the jet). Measured
with a helicopter ($385k) until the helicopter went; at starting opinion
that is now Novice 4.7, Inquisitor 3.5, Grand 3.3:

| Difficulty | At starting opinion | Without trying | With good financial play |
|---|---|---|---|
| Novice | 5.2 | not re-measured | not re-measured |
| Inquisitor | 3.9 | 2.5 | 4.1 |
| Grand Inquisitor | 3.7 | not re-measured | not re-measured |

"At starting opinion" is Act II income before the bloodlines wear support
down (pinned by `sim/economy/market.test.ts`). "Without trying" is the campaign bot's
median Act II month; "good financial play" the tycoon bot's (tissue,
arms dealing, releases and their royalties), its income plus its dark web sales (`npm run
batch`, 100 games, 24 months, 2026-11-29).

Funding was rebalanced on 2026-11-29 (user): regional contributions doubled
and the Vatican stipend halved on every difficulty, because the Act II books
only broke even (100 Inquisitor games: 79% dissolved for debt before; with
the change and arms dealing, a money-minded player was never dissolved).

## Pledges

Each region's contribution is multiplied by its pledge (60–200%). This
month's record: an operation that worked +8%, a nest/den/haven burned +12%
more, a lair +50% more, an artifact returned +10%; a known operation let run
−3%, a found site never hit −5%. Neighbours get a third. It settles at month
end and the monthly report lists who gives more and less.

## Losing

* The last Operational Base lost.
* **Half the regions hostile** (24 of 48 at −3), with a warning from the
  Holy See at 18.
* **Debt**: the first month end in the red brings auditors and a quarter of
  lay staff (scientists, engineers and analysts) walking out; the second, half the rest; the third dissolves the Order.

## The dark web

Dark web screen (K), **Buy** and **Sell** tabs. Code: `sim/economy/market.ts`,
`ui/screens/geoscape/MarketScreen.tsx`. It's the only place equipment is
bought.

**Never more back than was paid.** Equipment and aircraft sell at most at
their list price (× difficulty), less as their market tires; buying pays
list plus the tumbler's 20%. Research at $1,500 a point (× difficulty).

### Buy

* A catalogue on the left (**aircraft**, **equipment**, then **information**), the
  **cart** on the right: ship-to base (a drop-down), a quantity per line,
  subtotal, a **20% crypto tumbler fee** on the whole order, total, one
  payment. The fee is what stops buying and selling back from paying. The
  cart stays while the screen is closed; it isn't saved.
* **Aircraft** (the business jet, $1.5M) fly in to the chosen base in
  **40 hours**, one to a free hangar; a hangar is kept for each from the
  moment it's paid for. Selling one is in the base's Hangars (see Arms
  dealing).
* **Equipment** ships to the chosen base in **40 hours**, whatever and
  wherever (a dark-web parcel; lost if the base falls first).
* **Information**: public science (topics marked `trade: { public: true }`
  in `data/research.ts`) is ours the moment it's paid for, as if a lab had
  finished it; a project on it stops. Only topics whose prerequisites we
  know are offered. Public: the medicine (Field medicine, Combat surgery),
  forensics (Forensic pathology, Trace evidence, Stable isotopes, Forensic
  genetic genealogy), signals (Signal processing, Cryptanalysis,
  Credibility assessment), Palaeography, and the defence and
  industrial work (Composite armour, Bite-resistant weave, Shear-thickening
  fluid, Boron carbide, Image intensification, Doppler sensing, Tracking
  tags, Persistent ISR, Pyrotechnics, LED arrays, Pulsed xenon, Excimer
  lasers), however deep in our own vampire research their prerequisites
  sit (user, 2026-12-15: money buys a player with fiscal discipline past
  slow labs).
* **What's for sale**: equipment needing no research, or research that's
  public (public science, or ours once it has leaked). Some waits for the
  war (`afterFall`): the CADEX and its .338 rounds once three houses have
  fallen, in the workshops too (user, 2026-12-17). We can buy what we
  haven't researched, within reason. **Never** anything only we could
  have: vampire tissue, blood, captives, the bloodlines' heirlooms, or
  items built on our own vampire research before it's out. We are the
  world's authority on vampires; nobody else has any to sell.

### Sell

* **Vampire tissue** (a vampire's or a feral's sample from the stores, from the biggest pile; never an elder's): $500k, $750k after Vampire
  Physiology I, $1M after Haematology (user: research at an X-COM pace
  needs a revenue stream). Each sale costs heavy secrecy, a sample being
  proof: −4 Novice, −5 Inquisitor, −7 Grand Inquisitor (about 40, 50
  and 70 quiet days to win back; −10 to −20 was too harsh, user). Not for
  sale in Act I: the tissue is the Perfecti's ([story.md](story.md)).
* **No made-to-sell goods** (user, 2026-12-13): the workshops once made
  synthetic plasma, pheromone blockers, UV sterilisers and ceramic inserts
  for no other purpose than money. Nothing used them, so it was a chore to
  stay afloat. They are gone; **royalties** replace them, and the workshops
  make only what we issue or sell as arms.
* **Demand** per market (tissue, artifacts): a sale pays price ×
  demand, then knocks it down (10–20%); it recovers 1% a day (floor 10%).
  About 1.5–3 units a month each at full price.
* **Equipment** from a base's armoury (not what operatives carry), and
  **aircraft** from a Hangar: see Arms dealing.
* **Research**: the **releasable portion** of what only we know (topics
  with a `buyer` and a `release`: research.md, "Classification and
  release"), sold once, to pharmaceutical companies through cutouts,
  defence contractors, data brokers. The file itself is CDF and never
  leaves; the buyer gets the paragraph marked (R), the same science with
  the enemy taken out. We keep it all. Vampire science costs secrecy
  (0.3–0.5).
  30–60 days later it is **public**: the log says so, and items that need
  it appear on the Buy tab.

### Released research

User, 2026-12-13: the Order earns from its science by letting it out, not
by running a factory. A release pays twice.

* **The lump sum** when the (R) portion goes to its buyer: $1,500 a point
  × difficulty, once.
* **Royalties** every month end after that, because the licensee ships
  product: **15%** of the list price while the science is still ours
  alone, **5%** once it is public and others make it too, for **12 months**
  from the release (`ROYALTY_SHARE`, `ROYALTY_PUBLIC`, `ROYALTY_MONTHS`).
  A licence that has run its course pays nothing.
* Royalties show as their own line in the monthly report and in Details,
  and on the Sell tab under each released topic. All six releasable topics
  held at once are worth roughly $250k a month at Inquisitor, falling as
  each goes public and ending a year after its release.
* **Artifacts**: dens (30%) and havens (60%) sometimes hold one
  ($120–500k); every lair gives its line's treasure ($1–1.6M). Six named
  pieces per line. Sell (secrecy −0.5) or return it where it was taken
  (support +0.5, pledge +10%).
* Prices: Novice ×1.15, Grand ×0.85 (goods, artifacts, research, and
  equipment and aircraft sold; not what we buy). Nobody deals with an
  exposed Order.

### Arms dealing

User, 2026-11-29: the Order may run a black-market arms shop. Buyers never
say who they are.

* **No secrecy cost** (user): arms deals leave no vampire trail.
* **Anything an operative can carry, the workshops can make**, and any of
  it sells (`data/research.ts`, Manufacture): a job is generated for every
  item with a price that has none written. Base weapons need no research;
  researched items need their topic.
* **One rule for equipment jobs**: materials are **60% of the value the job
  adds** to the list price; a point of work adds about **$4,000** (rounds
  keep their batch work). An average engineer clears about $70k a month at
  full demand, about half what a trade good earns.
* **Feeder items** (`FEEDERS`): the better thing is made from the plainer,
  taken from the base's armoury when ordered, given back if the order is
  cut. A suppressed pistol, MPX or H&K 416 from the plain one; STF vest from a
  soft vest; heavy plate from a tactical vest; the
  advanced trauma kit from an IFAK; the
  vampire sedative from the thralls'; every special bolt from a standard
  one. Aircraft fuel tanks are the same idea, fitted to an aircraft in its
  hangar, and filled as they go in.
* **A market per item** and per kind of aircraft: list price × demand.
  An item's sale knocks its demand down by its value over **$120k**
  (`ITEM_MARKET_DEPTH`): one rocket launcher about 12%, a rifle 4%; an
  aircraft **35%** (`AIRCRAFT_DROP`). All recover 1% a day. Selling a
  little of many things pays best.
* **Aircraft**: built in the workshop (a jet: 300 points and $750k,
  needing a free hangar) or bought, and sold from the Hangars at price ×
  demand; fuel tanks add $400k.
