# Characters: unit models and animation

Every battle figure is a humanoid model on one shared Mixamo skeleton (65
`mixamorig:` bones), so one set of clips plays on all of them.

## Sources

* **Turnarounds**: front, side and back in A-pose on one sheet (ChatGPT),
  cut into three images, one per view (the side view, the figure facing
  right, goes to Tripo as its **right** view). Kept in `~/Downloads/vamps assets/<name>/` beside the rigged
  FBX.
* **Models**: Tripo, multiview to model, **Smart Mesh Nexus v2**, quads,
  face limit 1,000 (about 1,100 quads, 2,100 triangles). Texture standard,
  **colour only**: no PBR. Then Tripo's rig, Mixamo spec, biped.
* **Animation**: Mixamo clips, downloaded by hand from one of our own
  characters uploaded there (so the clips fit the Tripo rig's rest pose),
  FBX, Without Skin, 30 fps, no keyframe reduction, In Place. One file per
  clip in `~/Downloads/vamps assets/animations/`, named by the clip.

## Pipeline

```
B=/Applications/Blender.app/Contents/MacOS/Blender
U=~/Documents/Blends/Vamps/battlescape/units
$B -b --python scripts/import-unit.py -- <rigged.fbx> $U/<name>.blend [--height 1.78]
$B -b $U/<name>.blend --python scripts/check-unit.py -- check.png
$B -b --python scripts/export-units.py -- $U public/assets/characters [--only a,b] [--clips <dir>]
```

* `import-unit.py` makes the unit's **source .blend**. It keeps only the
  armature and its meshes, turns the figure to face −Y (Tripo's exports
  vary), and scales it to its height. It keeps only the colour map (512 px,
  packed) on a matte material, and fixes the head. Everything above the
  jawline goes wholly to Head, with a 2 cm fade into the neck. The jawline
  runs level with the Head joint at the back and slopes down to under the
  chin, kept within the head's width. The chin is read off the face's own
  side profile, between the Head and Neck joints: the last height before
  the profile falls back under 70% of the mouth's reach for two samples
  running. So a high chin on a long neck leaves the throat to the neck, and
  a beard's low chin goes with the head. Rerunning it
  overwrites the .blend.
* **Long skirts** (`--skirt`, vamp_f): Tripo ties each side of a gown to
  that side's leg, so a stride throws a sheet of it out behind. Below the
  hips the legs' weights are pooled and shared 40% hips, 30% each thigh
  (fading in over 15 cm): the gown follows the legs' average, swinging
  forward in a crouch and hanging still while they scissor. `--skirt <hem>`
  for a coat or robe that stops short (elder_jade 0.3, elder_nullarbor
  0.45): the fix fades out again below that height, so trousers and boots
  keep their legs. Set it low, near the cloth's own hem: a hem set high
  leaves the bottom of the coat on one leg, and a crouch kicks it out as a
  flap. (Splitting coat from boot by distance from the leg bones was tried:
  boot cuffs and layered hems tear.)
* **Stray weights** (`unit_kit.tidy`, every import): a finger bone's weight
  more than 8 cm from that finger goes to the hand if within 20 cm, else is
  dropped (Tripo ties coat flaps and robe edges to fingertips); a leg bone's
  more than 25 cm above the hips is dropped (armpits).
* **Clip size**: finger rotations keep only the keys a straight blend
  between their neighbours can't give within 0.002 per quaternion component
  (`unit_kit.thin`, about 0.2°): 120k finger keys become 12k, and
  animations.glb went from 3.5 to 1.9 MB with no visible change.
* **A held prop** (`--held Left|Right`; no unit uses it since Vos's cane
  went: a cane or staff fights a two-handed gun's grip): a loose piece of mesh
  beside that hand goes wholly to the hand (Tripo weights a cane to the
  thigh, so a kneel swings it through the coat).
* **A rig export without its material** (Tripo drops it when it rigs an
  uploaded model): `--texture colour.png` puts the colour map back, as
  long as the UVs are the ones it was painted on. Keep a painted fix as a
  PNG next to the FBX (`<name>_color.png`), so a re-rig can reuse it.
* **Hand fixes go in the .blend, after the import** (weights, texture
  paint). The packed texture saves with it, and the export embeds it, so
  nothing is lost between the .blend and the game.
* `check-unit.py` renders the front, left and back, with the texture and
  with the Head weights (`--head`: close on the head and neck). Look before
  exporting.
* `export-units.py` writes one GLB per unit (skinned, JPEG colour, no
  animation), and `animations.glb`: one armature, every clip as a named
  animation.
* **Clips are retargeted, not copied** (`scripts/unit_kit.py`): Mixamo
  returns clips on a T-posed skeleton with its own bone rolls, while our
  rigs rest in an A-pose. Each bone follows how its source bone turned from
  rest, after the two rest directions are lined up; the hips' position is
  scaled by the hips heights. `check-unit.py --clip x.fbx --frame n` shows
  a retargeted pose.

## In the game

`render/battle/figures.ts` loads a unit's character on first want (the
boxes stand in until then). It clones the figure per unit and gives it a
mixer.

* **Clips are fitted to each rig on load** (`fitClips`). They're keyed on
  one reference rig (civilian_m's skeleton in animations.glb), but Tripo
  rolls the same bones differently from rig to rig (90° and more on a
  re-rig), and a track holds a bone's whole turn from its parent. Each bone
  gets a fixed correction that keeps its turn from rest in world space, so
  any Tripo rig plays the clips. Only the hips' position is kept (scaled to
  the height); another bone's position track would impose the reference's
  bone lengths. animations.glb holds only rotations and the hips' travel.

* **Who wears what** (`characterOf`): agents by their armour and
  title: a `tactical` armour item (plate carrier, heavy plate)
  draws `operator_opscore_<f|m>`, any other armour or none
  `operator_lowvis_<f|m>`; a sister (Sr.) is `_f`, a brother or father (Br.,
  Fr.) `_m` (`agentLook` in battleSetup.ts sets the spec's `kit` and
  `female`; a change of armour mid-battle swaps the figure). The battle
  unit's `female` comes from the person in the campaign, from the title in
  a skirmish. Familiars (tier `familiar`) `familiar` (idling in `familiar_idle`
  unless they carry a long gun), other thralls `thrall`; ferals `feral` (with their own idle, lope, bite and
  headbutt clips); other vampires `vamp_m` or `vamp_f` (by `female` if set, else by id). An elder is their
  house's `elder_<bloodline>` (all six; Agnes is carcassonne's wherever she
  turns up). Base
  staff by their work and sex: scientists `scientist_<f|m>` (white lab
  coats), engineers `engineer_<f|m>` (navy coveralls, bib overalls),
  analysts `analyst_<f|m>` (fleece vest, field shirt and cargo trousers);
  other civilians and hostages by id.
* **Poses to clips** (`clipFor`): by side and by how the weapon is carried
  (rifle, pistol, unarmed: knives count as unarmed). Idle, crouch (crouched), move (the run; a vampire's walk; crouched, the sneak), fire, melee (knife; a vampire's bite), throw
  (the weapon slung meanwhile: it's thrown right-handed), death (one of
  three, by id; also bleeding and stabilised), torpor. One-offs hold their
  last frame; a body loaded lying goes straight to it.
* **Vampires walk** (user): never hurry. A long gun: `rifle_walk`, held in
  both hands; a pistol or nothing: `unarmed_walk`. Ferals keep their lope.
* **Moves keep the feet on the ground**: a figure moves at its move clip's
  own pace, measured off the planted feet (`scripts/clip-speeds.py`, the
  table `CLIP_SPEED` in figures.ts), scaled to its height, and both clip
  and pace quickened by `MOVE_RATE` (1.875, user). So a rifleman jogs (3.6 tiles a
  second), a pistol carrier runs (5.9), the unarmed sprint (6.4); a vampire walks
  (1.5 with a rifle, 2.0 without). A new move clip needs its speed measured.
* **Held items** go in the right hand bone, solved every frame:
  * A long gun: its grip (the model's origin) in the right palm, turned so
    its support marker (`<id>_support`, item-art.md) lies toward the left
    palm, rolled with the right hand. When the palms part (a throw), a
    socket measured on load in the firing clip.
  * A pistol: in the right fist (a little below the palm's centre), pointing
    the way the figure faces, pitched with the forearm: the left hand wraps
    the right, so the hands give no line.
* **Worn** (`render/battle/worn.ts`; user, 2026-12-14): an agent's kit
  shown on the figure, item models hung on its bones (`wornLook` in
  battleSetup.ts says what). Each character is measured at rest: the head
  (the eyes a fixed depth under the crown, under any built-in helmet; the
  nose before them), the back at the shoulder blades and the back of the
  belt, on the middle of the torso's skinned vertices.
  * **The head**: the thermal sight on a head mount (bare heads; the
    ops-core figures' helmet carries the arm), always down. Goggles are
    worn whole on a strap, pushed up on the forehead until needed: the
    multispectral goggles come down at night or below ground, the UAS
    goggles while their drone flies. Pushed up on a tactical helmet they tip
    further back and are let out a size, to sit on the shell's front.
  * **Slung**: the biggest long gun in the backpack, flat across the back,
    muzzle over the right shoulder. Drawn into the hand, it simply is
    there: no animation.
  * **The belt**: the best trauma kit carried (advanced over the IFAK),
    one, in the middle of the back of the belt; its detailed model, not
    the boxes it lies on the floor as.
  * `scene.html?bare&units=agent:rifle:tac:nvg:lowered:slung=rpg:belt=medkit`
    shows them (src/scene/main.ts).
* Blood pools follow the hips, so they lie under the body wherever the
  fall left it.
* Shadows redraw four times a second for idles (playback redraws every
  frame).
* `scene.html?bare&units=agent:rifle,vampire:,thrall:pistol:crouch` shows
  figures on open ground; `&pose=fire&pt=0.3` freezes them in a clip, and
  `look`, `tilt`, `fov` and `facing` make close-ups (`src/scene/main.ts`).

## Conventions

* Heights: humans 1.78 m, vampires 1.89 m (`TORSO` in `UnitLayer.ts`).
* Textures 512 px, colour only; units get the game's matte material, never
  Tripo's PBR (too shiny).
* Tripo's helmet holes and similar small detail can come out wrong: fix
  them by texture paint in the unit's .blend.

## Open

* Which kit (tac, low-vis, ops-core) an operative wears.
* Long coats (vamp_f) are skinned to the legs: lying down, the skirt
  wedges up.
