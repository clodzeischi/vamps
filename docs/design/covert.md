# Covert work: HUMINT, cover-ups, judged events

Everything covert under way or on offer is in Control's **Operations** tab,
in its Covert actions column. Anything under way can be called off at any time: money spent, operatives
home, secrecy −1, no roll.

## Sources (user)

Code: `sim/intel/sources.ts`, `sim/intel/humint.ts`. A source is a **person
on the map with a file**: identity (name, age, occupation, city), **pattern
of life**, **what they can see** (the den tree they sit near: enduring
access), **where they stand on the houses** (unaware, uneasy, afraid, or
theirs: a double), **where they stand on us** (hostile, wary, open,
committed) and **why they'd help** (faith, money, grievance, fear). Most of
it is unknown when the file opens; the panel says "Unknown" and our
assessment (value, betrayal risk) uses only what we know.

* **A relationship, not a roll.** A **contact** (dimmed pin, unpaid) is
  developed over meetings: the **first meeting** fills in the file and
  asks nothing ("two hours at a café; relatively cautious, but candid"),
  the **second** adds a little intel and a better read, from the **third**
  the **pitch**. Recruited, they are an **agent** (bright pin, a monthly
  fee) and are **debriefed** for as long as they last.
* **Meetings are covert jobs** (run like cover-ups): one handler, a day or
  two, a few thousand dollars. What they test: the first meeting
  Insight and Tradecraft; after it, **the motive**: faith Faith, money
  Insight, grievance Combat, fear Tradecraft (the brief hints at it once
  the motive is known). How hard: where they stand on us; easier once we
  know their pattern of life. A good meeting may warm them a step; a bad
  one cools them; a hard one gone wrong and they walk (secrecy −1).
* **Handlers grow** (user): HUMINT is a handler's whole job, so a meeting
  trains every aptitude it leans on, the main one most (success 2–4, else
  1–2; the others 1–2, else 0–1), more than a mission gives, so a
  dedicated handler keeps up with the shooters.
* **What agents do is their occupation's job** (the three below).
  **Source agents come in two tiers** (user), never shown, set by who they are
  (`sourceTier`):
  * **Low** (night porter, nurse, paramedic, bartender, taxi dispatcher...):
    they have seen **one nest** and tell it at the first good meeting. After
    that they have nothing; recruiting one buys no intel and no HUMINT
    collection, money spent for nothing.
  * **High** (police detective, emergency physician, coroner, police
    dispatcher, city councillor, public prosecutor, hospital administrator):
    **enduring value**. They see a den tree and give up its nests a debrief
    at a time, then point to the den (ten days between debriefs). When their
    den falls they find the next one near them. Recruited, they add HUMINT
    collection (0.2), and they report operations in their region unasked: a
    HUMINT lead, 8% a day for each operation nobody has found.
  **One high-tier source per den tree** is the aim. **Look for a source**
  around a known site always finds a high-tier one.
* **Doubles** are an Act II and III mechanic (user): none in Act I, whose
  false leads are only weak ones (no double candidates, source leads or
  agents turned). They read like anyone else (they play frightened). The trap
  springs at any meeting after the first (more at the pitch): the handler
  is taken unless a support agent's ratline gets them out (secrecy −2). A good meeting may
  **catch** one (the handler's Insight, easier with their habits known):
  then **Spring their trap** turns their next meeting into a lead for an
  armed team (the old double plays: the sweep, the snatch, the escape
  battle).
* **Europe after the fall** (user): every source held there dies at the
  fall (dossiers: killed). While Jade's head lives, doubles are many
  everywhere ([story.md](story.md), the fronts).
* **Neglect**: a contact not met in 30 days goes cold; an agent not met in
  45 drifts a step from us about once a month and quits below hostile. A
  frightened agent who doesn't trust us may be turned by the house,
  silently.
* **Where contacts come from**: source leads (**Make contact**: no team is
  ever sent to a source), a **source requirement** (user: the analysts are
  told who and where, "a support agent in South China"; a task in the
  section's queue ([intelligence.md](intelligence.md)), leaning on HUMINT,
  then CI (which vets out doubles) and OSINT; it puts forward two
  candidates, about a week at the start; a source agent is placed near a den
  of the region, and where a house works some candidates are its doubles),
  and **Look for a source** around a known nest or
  den (one operative, 3 days): someone in its periphery, with a view of the
  den tree, who doesn't know us yet (a few are already the house's).

| Job | Does | Fee/month |
|---|---|---|
| Support agent (user: access and ratline in one) | Gets us in and out: opens regions below 0 support to our jets, Europe included after the fall; hears operations there (0.1); runs the ratline to our nearest base (dashed green on the globe; a handler out of a double's trap 60%). $25k each time they act | $25k |
| Influence agent | +0.004 support a day; halves bloodline media damage there | $30k |
| Source agent | Low tier: its one nest, at the first meeting, then nothing. High tier: HUMINT collection in its region (0.2), its den tree at debriefs (and the next when it falls), and operations reported unasked | $25k |

Fees scale ×0.6–1.6 by region funding, +15% per point of hostility, and by
motive (money ×1.5, faith ×0.5, grievance ×0.8), fixed at recruitment.

* **Sources** of leads: SIGINT (8% doubles), HUMINT (15%), OSINT (5%), and
  **volunteers** (25%), who come forward about unfound operations anywhere,
  about two a month worldwide (60% of them real), and start warmer to us.
* **Agent calls**: about one per agent every 50 days (more in a living
  bloodline's homeland and at low secrecy). A judged job; on hard ones a
  failure burns the agent and some failures burn every agent in the region
  (secrecy −2). Ignored: 15% the agent is lost. Tune `CALL_RATE`.
* **Disinformation offers** (about monthly while we hold an agent): false
  trail (the line's next operation delayed, its sites trapped for a
  stronger strike), counter-story (only where support was pushed down),
  bait (a den clue, two at hard tiers). "Intel" calls reveal a nest of the
  house. Same burn rules.

## Detainees (user)

Code: `sim/intel/interrogation.ts`. A thrall or vampire taken alive is a
source with its **own lifecycle**, filed under Intelligence, Sources
(Detainees), with the same markings as a source's file. Containment only
shows the cells; each opens its file.

* **Held → broken.** One or two operators free at the base where it's held
  sit with it: a **session of about 12 hours** (12 h for an interrogator of
  100 Tradecraft + Insight; 6 to 24; a second one shortens it by a quarter
  and helps a little). Success is Tradecraft and Insight against 45 for a
  thrall, 65 for a vampire. Failed, nothing comes of it; try again. Broken,
  it tells what it knows **once**: a den's vampire, the lair (as DOMEX
  does, [intelligence.md](intelligence.md)); anything else, a den clue.
* **Broken → turned (thralls only, never a vampire).** Only an interrogator
  **above 150** Tradecraft + Insight can turn one (130 once Thrall
  dependence is studied); a session, against 70.
* **Turned → sent back to its house**: it goes home as our source agent (half
  fee) and **always points to a den** (user, 2026-12-20): a nest's thrall,
  the den over it; a den's thrall, or one whose den is known or burned,
  another den of the house (a den's worth of clues if none is left). Never
  the lair: only a den's master or its devices give that.
* Otherwise a thrall is **released** (to a convent hospital), a vampire
  **destroyed**. Operators in session are busy (status, Under way).
* **Seized devices are attributed to a person** (as DOMEX is in F3EAD, user): a
  den's phones and laptops are its lieutenant's. If we hold a vampire taken at
  that den, they're in its detainee file; otherwise the lieutenant is a
  **subject** (Sources, Subjects: "Den lieutenant, Brasilia"), at large, with
  a file of his own. DOMEX is started and stopped from that file
  ([intelligence.md](intelligence.md), Climbing); Houses shows only where it
  stands, and Under way opens the file.

## Cover-ups

Code: `sim/campaign/coverups.ts`. Off-screen jobs (XCOM 2 covert actions) offered as
a steady trickle, more after noise and at low secrecy, usually where the
last incident was. Money and 0–2 operatives for 1–7 days. Failure can backfire
(secrecy and local support lost). Includes four **nerve** jobs that test
Faith as steadiness where most people break (the door, the half-taken, the
chapel, the furnace) and Combat jobs (the lock-up, the hunters).

**Biological, not demonic** (user, 2026-12-15): the uncanny in a cover-up
has a cause from the lore: a thrall at the door, a victim in withdrawal
from the bite, a vampire in torpor taken for dead, a feeding left as a
message. Faith is what people do (grief, prayer, the penitential rite
canon law requires for a violated church), never a force that acts on
them or on the vampires: no cold rooms, candles that won't burn, voices
of the dead or influence that spreads from a victim.

**Media campaigns** (`sim/campaign/media.ts`): quiet, sustained or saturation per
region, paid daily, +0.35 / +0.75 / +1.25 support a month; saturation costs
secrecy.

## Judged events: who to send

Code: `sim/intel/judged.ts`. Cover-ups, agent calls and disinformation hint in
the text at who to send and how hard it is. **Nothing names the stat or
shows the odds** ("just hints, not SEND HIGH FAITH GUY"). The picker lists
free operatives in roster order with all stats, none preselected.

* Each situation has 2–3 **readings** with their own stat weights and hint;
  some are red herrings (a panicking agent wants a bodyguard but needs
  calming: Insight).
* **Tiers** telegraph difficulty: easy 30%, routine 45%, hard 20%, very
  hard 5%. Difficulty 26 / 38 / 48 / 58, whatever the aptitude.
* Roll: the one skill curve every check uses (`sim/people/skill.ts`: mission
  plays, these jobs, turning a thrall): `0.5 + (skill − difficulty) / 50`,
  clamped 5–95%; skill is best × 0.6 + average × 0.4 (in the field, plus
  the kit's bonus and the team-size modifiers). The right operative beats a
  random one by ~25 points on routine jobs, so reading the text pays.
* Easy and routine failures are mild; only hard ones backfire or burn.
  Rewards scale ×0.75 / 1 / 1.4 / 1.8.
* A failure's debrief says, in the fiction, whether it was a misread, the
  right person short of experience, or bad luck.

**Register** (user): every covert offer, lead, walk-in and debrief reads as
reporting at an intelligence desk: who, what, where, the deadline, what is
needed; observed indicators, not mood; results as outcome then consequence.
No metaphor or flourish; the uncanny is reported flatly ("attendants report
it moved in the drawer"). Operatives are "our operative", never gendered.
The cardinal's openers and story messages stay in his voice but read as cables:
fact, assessment, instruction, no sentiment.

**Hint vocabulary** (keep it consistent so players learn it). Every hint
carries at least one plain cue for its main aptitude, and a mixed reading
carries one for each (user, 2026-12-15):
* Faith: grief, guilt, fear for a soul, confession, "hasn't slept since",
  someone who saw one of them, clergy. Nerve: a scene few could stay in, a grieving
  family at the door, a victim in withdrawal, a body that is not dead.
* Insight: a shifting story, a moving price, an offer too good, a hidden
  motive, a bluff.
* Tradecraft: cameras, locks, records, servers, being watched, unseen,
  lifting something.
* Combat: hard men, debt collectors, muscle, threats.
* Easy: careless, bored, retiring next month. Hard: wary, burned before,
  another buyer. Very hard: a professional, the ministry, "already told
  everyone".

Not judged yet: turning a thrall (50). Next: more
situations, and Church requests through the cardinal where what's asked for
isn't what's needed.
