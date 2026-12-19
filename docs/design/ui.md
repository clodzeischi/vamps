# UI: structure, look, controls

## Principles (user)

* One place per action; no duplicate shortcut buttons; hide what isn't
  built.
* **Labels only** on tabs, tiles and buttons; cost, time, consequences and
  why it's blocked go in the tooltip (`TooltipLayer`). Blocked buttons
  stay hoverable. Buttons whose label changes keep a fixed width.
* **A button never moves when it's clicked** (user, 2026-12-13): nothing
  its click changes may shift it, or shift the button next to it. Put
  buttons where text or content that changes can't push them (not after a
  line whose length follows the state; fixed widths where they must sit
  inline); a window that grows hangs from its top rather than being
  centred. The kit window's quick kits sit under the operative's sheet
  for this reason.
* **Item tooltips are cards** (user: not a wall of text; `ui/itemTip.ts`):
  the name, a dim line of group, size and kit, figures as rows with
  coloured values (profile green to red, harm red, price gold), effects as
  bullets, the description last under a rule. The tooltip's markup (`## `
  title, `~ ` subtitle, `@ label⇥value⇥tone` row, `* ` effect, `> `
  prose) is open to any other tooltip.
* **No redundancy in a tooltip** (user, 2026-12-15): it doesn't repeat
  the button's label or a cost the button already shows (a chip's TU), an
  item's description doesn't repeat its name, rows or bullets, and no
  sentence has two colons: text joined after a "Label: " prefix (a job's
  or lead's title, a discipline's or an asset's blurb) has no colon of its
  own.
* **Closing** is one ✕ in the top right corner, everywhere.
* Internal mechanics (rates, thresholds, odds) stay hidden: the player
  sees state, not the formula.
* Visual indicators over bare numbers: segmented bars, coloured by kind.
  Each aptitude has a colour (by its place in its role, so a column keeps
  it): the number sits against its own bar, both in that colour, and
  wherever a task names what it tests it uses the same colour.
* Everything that wants an answer on the globe has a pin: leads, sites,
  cover-ups (red squares).
* Equipment lists (workshop, dark web) are grouped by shelf: Weapons,
  Ammunition, Armour, Grenades, Medical, Equipment, Samples.
* No browser menu on right click, except in text fields.
* **Screen sizes** (user): the smallest promised is a **1280 × 720**
  screen, which in a browser window leaves the page about 1280 × 650 (a
  1080p laptop at 150%). There everything fits: nothing off the screen or
  cut by its box, no controls on top of each other, no label cut without
  its whole text in a tooltip; panels may scroll inside, the page never.
  Designed for 1440 × 900. Below 1280 wide things should give way
  sensibly (a strip stacks, a column drops under another), not promised.

## Structure

* **Places** follow the objects: region › base › facility › thing. The base
  view (H) is full screen: facility tiles on the left (Overview,
  Personnel, Hangars, Workshops, Containment once there's a cell, Stores,
  Construction; kit is a window, by a right-click on an operative), the chosen one beside it; ◀ ▶ between bases.
  Overview has activity and metrics only; **building happens only in
  Construction**.
* **Screens** each have a button in the top bar, always there (user: the
  Control menu went): 1 Bases, 2 Operations, 3 Research, 4 Intelligence,
  5 Dark web, 6 Ledger, 7 Archive (the lore: story.md): plaques like the Menu button, all one size, with a
  dot when one wants attention. The open one is lit; its button or key closes it again. Screens (these and a base's)
  open as a **1280-wide panel**, centred under the top bar, the globe
  dimmed around it (user).
* **Top bar**: funds and secrecy left; the screens' buttons in the middle;
  the map overlay and **Menu** (also Esc) right.
* **Map overlays** colour the regions only, one at a time: Support, SIGINT,
  HUMINT, Access, IO, Vampire activity (our assessment, never the truth),
  with a key under the bar. Activity counts leads, sites found, the
  houses' operations we missed (known afterwards by the support they cost)
  and media campaigns, fading over a month or two; hovering a region names
  the houses we can put it to (a lead names none), so a house's busy region
  shows (user).
* **Objectives** top right, the same as in battle (never ahead of what
  the player knows). Left column: the region picked on the globe, and
  **In the field**: every team, site, offer and lead, a line each (name, time
  left) with **Open** and **Focus on**. Open (also a marker's click, or
  anything that points at a thing) shows its **details in a dialog** over the
  globe, wide enough to read; Focus on turns the globe to it and marks it,
  the details closed (user: the narrow card was too smooshed). Esc closes
  the dialog, then the mark. **Under way** bottom right. **Messages** bottom centre: the last three, "All
  messages" opens them.
* **Aircraft** (after Phoenix Point and X-COM; user, 2026-12-06): an
  **Aircraft** roster tops the left column, every jet always there. A base
  with jets on the ground wears a small jet icon per jet at its top right
  (user). Clicking a place where jets stand on the ground (a base, a
  refuelling station, a target, an airfield; user, 2026-12-13) **opens it
  out**: the place in the middle and a circle per jet, each joined to it by
  a line, names beneath. It unfolds from the middle and folds back into it,
  animated both ways (user). The middle opens the base's screen (a
  station's or target's panel; an airfield has none), a jet selects it (a
  click away folds it back; a place without jets opens its dialog as
  before). Picking a jet (fan or roster) selects it: its rings show and its **card**
  sits in the left column, not in a dialog, so the globe stays live.
  **Right-click** (or Ctrl-click) with it selected opens a small menu at
  the pointer: **Go to** each destination there (a lead, a site, a base,
  a station), or "Go to near (town)" on bare land (an airfield); the
  flight plan confirms. Esc or a click on empty globe deselects. Loading
  is on its sheet in Hangars (base.md).
* **Build menu** (user): with no jet selected, a right click on empty
  land opens a menu at the pointer: the nearest town and the region, then
  New base, New SIGINT station and New refuelling station with their costs
  (a dot in the marker's colour; one that can't be built greyed, why
  beneath: one there already, or not enough funds). A region closed to us
  (support too low, Europe shut) says "Restricted region. Cannot build."
  and why. A pick opens the naming dialog for that spot. Esc or a click
  away closes it.
  It is the only way to build an installation: the Bases screen just
  lists them.
* **Crowded places** (user, 2026-12-17): events in one city (leads,
  targets, sources, cover-ups) are drawn as **one marker**, the most
  pressing (lair, target, lead, cover-up, source). The hover label lists
  everything under the pointer (kind and name; with a jet selected, which
  can be flown to); a click on several **opens them out** as the jets'
  fan does: the city in the middle (it folds the fan), a circle per thing,
  its kind beneath and its name in the tooltip (a cover-up, a source
  meeting, an agent's call… each by its own name); a circle selects its
  thing, a jet at once (never a second fan) (right-clicked with a jet selected, the Go to menu lists each).
* **Base screen header** (user): the title is the base and its region,
  "Base Padova (Italy and Malta)", then ◀ n of N ▶ with more than one
  base ([ and ] do the same, staying on the section), and ✕. No crumb trail (the base's buttons on the left are the
  way round) and no funds (always in the top bar).
* **Work screens look and work alike** (user): Research, a base's
  Workshops and the Intelligence Section (`geoscape/work.tsx`). The
  **team strip** tops the right-hand panel: on Research and the Section
  the queue's panel (beside a 360px column of what can be started); in
  Workshops, whose left column is the base's buttons, the whole workshop
  panel. It shows how
  many (the Order's scientists, the base's engineers, the section's
  analysts), their **total** on each aptitude in its colour, as a number
  with no bar (work goes at the sum, so it has no ceiling; what it covers,
  the average and the best in the tooltip), each name and number close
  together as a chip edged in its colour, the four grouped on a darker
  ground, and Hire on the right. Where the panel is narrow (a smaller
  screen) the count goes above and the four stack 2 × 2, Hire beside them,
  centred. Then what can be started and the **queue** (one row everywhere: place,
  job, how many, time left, remove; how it stands, what it leans on and
  the bar under; drag to reprioritise), then the chosen research project
  or the work order. Every job shows what it leans on (each aptitude's
  share and the team's total on it, `JobSkills`). One verb: **Queue**.
* **Loading screen** before each battle: the emblem pulsing until the view
  has compiled and drawn.

## Look: the console

On trial since 2026-11-25: between Phoenix Point's polish, the
Inquisition's purple and gold, and 1994 X-COM's bevelled consoles.
`ui/reliquary.css` restyles over `theme.css`. Materials: *plate* (panels:
gunmetal with a hint of aubergine, scan lines, two corners cut; bad news a
blood-red edge), *key* (raised buttons and tabs), *lit* (the chosen tab),
*gold* (the primary action), *pressed*, *card*, *well*. **Gold is for
headings, icons, what's chosen and the main button, never frames.** A
button repeated down a list (Recruit, Hire) is plain, not gold. The
main menu is a tabbed console (New, Load, Skirmish, Settings, Credits).
New has two checks on top, Cardinal's guidance and Brutal (no saving in
battle, aptitudes grow 10% faster), then the three difficulties in a
column, names only (the blurb in a tooltip): clicking one starts the
campaign, no separate Begin button.

* **Font**: system monospace everywhere, no web fonts; type scale at the
  end of `theme.css`, nothing under 11 px.
* **Icons**: game-icons.net (CC BY 3.0, credited), via
  `scripts/build-icons.mjs`.
* **The OPV emblem** (a goat's skull on a sword over a cross pattée)
  replaces any cross imagery: no plain crosses anywhere. Alpha masks from
  `art/emblem/opv-logo.png` tinted in CSS (`Emblem.tsx`), the favicon, the
  Faith icon.

## Geoscape models

Aircraft in flight and installations are small glTF models drawn as
holograms (additive, bright at the edge, in the bloom), by
`render/globe/geoModels.ts`. One rule for all (in Blender):

* 1 m = 0.001 globe units, modelled at the size it should show; origin
  where it sits (an aircraft's centre on its path), nose −Y, Z up.
* One mesh `body`, plus `*_rotor` parts that spin about their Z while it
  flies and the clock runs.
* The material name picks the palette: Holo Gold (aircraft), Blue (SIGINT),
  Brass (bases), Green (HUMINT agents). Installations are dimmer.

Built: airliner, business jet (our jets), and the **medallions**
(user: every map marker in the HUMINT medallion's style and size): the
HUMINT one by hand; base (castle), SIGINT (dish), airfield (aircraft),
cover-up (mask), lead (glass), site (fangs), lair (the vampire) built by
`scripts/build-medallions.mjs` from game-icons emblems, each in its
marker's colour, with the small pulse; on the globe each is drawn a third
  bigger, on a dark disc with a crisp edge in its colour, so it reads over
  city lights at night (user). A **contact** (a source not yet
ours) is drawn pale and in scan lines; a recruited asset solid green.
Sources outside the repo; export in [tooling.md](tooling.md).

## Keys

`ui/keys.ts`, rebindable in Settings, one set per screen (3 is Research on
the globe and the third operative in battle); taking a key in use swaps
the two; Esc is fixed. Geoscape: Space pause, + − the interval, 1–7
the screens, M the next overlay, [ ] the previous and next base (in a
base's screen, on the same section). Battle keys: [tactical.md](tactical.md).

## Files

Sources, detainees, research reports and the Archive are **the section's files**
(`ui/screens/geoscape/sources/file.tsx`): a classification banner top
and bottom, the header, numbered paragraphs with portion marks. On the
console's own striped panel, not paper (user). **One banner everywhere**
(`ClassBanner`; the house detail carries it too): tinted and outlined,
lettered in its colour. Grey Restricted, red CDF only, yellow OPV only
(levels: base.md). Sources and detainees are OPV only.

