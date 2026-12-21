# Campaign design priorities

Discussion notes from 20 December 2026. These are proposals for future playtests. The current rules and development plan remain in the [design index](../WEB_PORT.md).

**Give the world memory.** A decision made in January should still matter in March. The player should be able to trace the consequence back to an operation, a person or a piece of evidence and decide what to do about it.

## 1. Give elders the ability to recognize and counter a strategy

The Order can concentrate almost everything in the Americas, dismantle Huaca and move straight on to Ashgrove. The existing fronts, relocations and reprisals put pressure on the Order. What would Ashgrove do if it realized its lieutenant was about to fall?

Start with one response. After repeated losses, a surviving Huaca contact warns Ashgrove. Ashgrove can divert guards from one of its own sites to cover an evacuation. An intercepted message or a captive can reveal the transfer. The player can rush the raid, follow the evacuees or exploit the weakened site.

- Give each elder limited knowledge and resources. A response should depend on what reached the elder and cost the house something.
- Give each house a distinctive response. Jade could plant misleading intelligence, Nullarbor could trace aircraft registrations, and Agnes could coordinate several houses.
- **Playtest question.** Can the player explain what the elder learned, how it learned it and why that changed the next operation?

See [intelligence](intelligence.md) and [story](story.md).

## 2. Make operatives matter across a whole career

On seed 42 the Order lost eight operatives by the end of January and still fielded twelve for the decisive assault in February. The roster recovered quickly. The simulation cannot tell us how a human player felt about those losses.

Start by recording meaningful events on each operative's profile. Include escapes from Padova, rescues, captivity, fallen teammates and elder kills. Carry those details into memorials. Let repeated deployments establish trust between named people. Explore how shared experience affects a rescue or the response to a death.

A survivor of Padova who helped destroy Huaca could later train recruits or command a base. That gives an injured veteran a future and gives the player a reason to think twice before risking them.

**Playtest question.** When choosing between two equally capable operatives, does the player remember something either one did and change the deployment because of it?

See [operatives and missions](geoscape.md) and [characters](characters.md).

## 3. Let public incidents develop into investigations

Keep the global secrecy meter. Aggressive play already puts it under pressure. Preserve evidence from individual operations so the player can see which incident is still dangerous and intervene.

For example, a witness films the San Francisco den raid on February 12. Four days later police identify the vehicle. On February 21 an investigator connects it to an earlier operation in Tijuana. The linked case could expose an operative, a patron or a base.

Start with one chain that uses existing witnesses, cover-ups and intelligence assets. Show the evidence, the next likely development and what is at risk. A successful intervention should change the case itself, such as preventing the vehicle from being linked to Tijuana.

**Playtest question.** Can the player identify which past raid created today's problem and make a meaningful choice between protecting the team and pursuing the next lead?

See [covert work](covert.md) and [secrecy and open war](geoscape.md).

## Evidence behind the ranking

The player's benchmark was defeating Huaca and Ashgrove before mid-March on Novice. The [Americas bot](../../src/sim/bots/americas.ts) concentrated intelligence, fuel stops and assault teams in the Americas. The following results cover January 1 through February 28, 2027, on Novice, using the same 50 validation seeds (101–150) for both policies.

| Outcome by March 1 | Existing campaign bot | Americas bot |
|---|---:|---:|
| At least one house defeated | 0/50 | 46/50 |
| Both Huaca and Ashgrove defeated | 0/50 | 37/50 |
| Campaign lost | 1/50 | 0/50 |

Of the 37 double victories, 27 ended below 30% secrecy. Across all 50 Americas runs, 31 ended below 30%. Seed 4 defeated Huaca on February 1 and Ashgrove on February 15, finishing at 25.6% secrecy. Seed 42 defeated Huaca on February 28 after an earlier failed den assault.

These runs used abstract combat. They show how much opening strategy matters. They leave manual combat, emotional attachment and the long-term cost of the opening untested. Revisit the ranking after a human playtest and a longer campaign.

To reproduce the Americas runs with the [campaign runner](../../scripts/americas.ts), run these commands from the repository root. The first prints a detailed campaign log. The second prints one summary per validation seed.

```sh
npx vite-node scripts/americas.ts 42
npx vite-node scripts/americas.ts 101-150
```
