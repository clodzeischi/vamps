// The people behind the dispatches: the Order's cardinal, who hands the player
// its work, Padova's two advisors, and the eldest of each bloodline (docs/design/story.md).
// Portraits live in public/assets/portraits (480×600 JPEG, 4:5, head and
// shoulders). A person without one gets a framed placeholder.

import type { Advisor, SceneId } from "../sim/core/state";

export interface Person {
  id: string;
  name: string;
  /** Short form for captions ("Cardinal Valsecchi"). */
  short: string;
  title: string;
  /** File in public/assets/portraits, if we have one. */
  portrait?: string;
}

export const CARDINAL: Person = {
  id: "cardinal",
  name: "Cardinal Ettore Valsecchi",
  short: "Cardinal Valsecchi",
  title: "Prefect of the Ordo Potestatis Vera",
  portrait: "cardinal.jpg",
};

/** Padova's head of research and chief engineer: real staff on its roster (they can quit or die),
 *  who coach the prelude and speak for their department while they are with us. */
export const ADVISORS: Record<
  Advisor,
  Person & { female: boolean; culture: "german" | "italian" }
> = {
  science: {
    id: "science",
    name: "Dr. Anna Lehmann",
    short: "Dr. Lehmann",
    title: "Head of Research, Base Padova",
    portrait: "scientist.jpg",
    female: true,
    culture: "german",
  },
  engineering: {
    id: "engineering",
    name: "Matteo Conti",
    short: "Matteo Conti",
    title: "Chief Engineer, Base Padova",
    portrait: "engineer.jpg",
    female: false,
    culture: "italian",
  },
};

interface Elder extends Person {
  bloodline: string;
  /** What the Order knows of them, once it knows enough (the second page of the chronicle). */
  bio: string;
  /** What they say when we find their lair. */
  reveal: string;
  /** For generating a matching portrait (docs/design/story.md). */
  prompt: string;
}

/** The eldest of each line: the one who sleeps in its lair. */
export const ELDERS: Record<string, Elder> = {
  ashgrove: {
    id: "ashgrove",
    bloodline: "ashgrove",
    name: "Josiah Ashgrove",
    short: "Josiah Ashgrove",
    title: "The Patriarch of House Ashgrove",
    portrait: "ashgrove.jpg",
    bio:
      "Subject: Josiah Ashgrove. Former deacon, Bristol. Turned 1636 at Amsterdam, among the English Separatist congregation there, by a woman from the south of France; emigrated to Massachusetts Bay within the year. " +
      "Holdings have moved from land to railroads to newspapers. Current role: non-executive chairman of the Ashgrove Foundation. " +
      "Has funded hospital wings for at least nine state governors. No public litigation lost on record.",
    reveal:
      "You have found the house. Wipe your feet. I have buried better men than you in its garden, and they were all very sure of themselves too.",
    prompt:
      "an elegant old-money American patriarch, apparent age 60, silver hair swept back, clean-shaven, thin smile, charcoal three-piece suit and a mourning pin, in a wood-panelled Boston library at night",
  },
  huaca: {
    id: "huaca",
    bloodline: "huaca",
    name: "Inés Quispe Sisa",
    short: "Inés Quispe Sisa",
    title: "The Silver Widow of the Huaca Line",
    portrait: "ines.jpg",
    bio:
      "Subject: Inés Quispe Sisa. Born Potosí c. 1575, to an Inca noblewoman and a Spanish mine owner. Sold as a girl, c. 1585, to settle her father's debts, to a foreign woman who had come up from Lima with the silver fleets; raised by her as a daughter, not a servant. Knew what the woman was from childhood and refused to be turned for some thirty years; turned c. 1620, at about forty-five. " +
      "Interred by Church authorities three times (see Dominican archive, Lima). " +
      "Financial interests: mining. Her personnel are concentrated wherever the line holds concessions.",
    reveal:
      "Three times your Church put me in the ground. Come and try a fourth. Bring your priests. I remember all their names.",
    prompt:
      "a regal Andean woman, apparent age 40, high cheekbones, black hair braided with silver thread, dark embroidered colonial-era dress under a modern black coat, a silver tupu pin, candlelit adobe chapel with gold leaf behind her",
  },
  carcassonne: {
    id: "carcassonne",
    bloodline: "carcassonne",
    name: "Agnes of Toulouse",
    short: "Agnes",
    title: "The Last Perfect, mistress of the Serpenta Sigil",
    portrait: "agnes.jpg",
    bio:
      "Subject: Agnes of Toulouse. Weaver's daughter, Toulouse. Received the consolamentum at nineteen; preached in the Lauragais for some twenty years before the siege. " +
      "Every other bloodline we have traced leads back to Montségur; she is the last of those who walked out of the fire. " +
      "No recorded instance of her feeding. Behaviour: deliberate, unhurried. Assessed hostile to the Church without exception since 1244.",
    reveal:
      "So you found my house. I have been waiting for you since your Church lit the fire at Montségur. Come up the hill, children. The stairs are old, and I will be at the top.",
    prompt: "",
  },
  sahel: {
    id: "sahel",
    bloodline: "sahel",
    name: "Zahra of Taoudenni",
    short: "Zahra",
    title: "The Salt Queen of the Sahel Brood",
    portrait: "zahra.jpg",
    bio:
      "Subject: Zahra of Taoudenni. Salt caravan operator out of Taoudenni in the 1340s; turned on the Timbuktu route by a woman travelling with a Majorcan trader. " +
      "Selects and breeds thralls for endurance, as she once bred camels. " +
      "Holdings: transport, mining, and the security that guards them, from the Maghreb to the Cape.",
    reveal: "The desert has buried empires, little priests. It will not even notice you.",
    prompt:
      "a commanding Saharan woman, apparent age 45, dark skin, indigo veil drawn back from her face, silver and amber jewellery, a heavy indigo robe, standing in a lamplit desert fortress of salt-block walls at night",
  },
  jade: {
    id: "jade",
    bloodline: "jade",
    name: "Shen Wuyou",
    short: "Shen Wuyou",
    title: "The Chancellor of the Jade Court",
    portrait: "shen.jpg",
    bio:
      "Subject: Shen Wuyou. Secretary in the Ming secret police (Embroidered Uniform Guard) in the 1570s; turned c. 1577 by a European woman who came to Macau on a Portuguese ship. " +
      "Has held posts under nine dynasties and governments since, never under his own name. " +
      "The Jade Court is the hardest of the six lines to collect on. Its compartmentation is by design.",
    reveal:
      "I have read every report you ever filed about me. They were very thorough. I corrected the spelling.",
    prompt:
      "a gaunt, composed East Asian man, apparent age 55, close-cropped grey hair, round wire glasses, a black Mandarin-collar suit, a jade ring, seated in a dim modern office with a Ming scroll painting and city lights behind him",
  },
  nullarbor: {
    id: "nullarbor",
    bloodline: "nullarbor",
    name: "Cornelis Vos",
    short: "Cornelis Vos",
    title: "The Wreck-Lord of the Nullarbor Kin",
    portrait: "vos.jpg",
    bio:
      "Subject: Cornelis Vos. Under-merchant, Dutch East India Company. Turned at Amsterdam in 1640, before he sailed; wrecked on the coast of New Holland in 1641. " +
      "Of 190 aboard, Vos is the only one recorded again. Forty years of exposure in the region are assessed to account for his line's daylight tolerance, the highest of the six. " +
      "Holdings: pastoral stations, ports, pearling.",
    reveal:
      "The sun out here kills ordinary men in an afternoon. I have walked in it for three hundred years. You'll want a hat.",
    prompt:
      "a weathered, sun-scarred Dutch sea captain, apparent age 50, pale grey eyes, close-trimmed red-grey beard, a modern linen shirt under an old VOC officer's coat, standing on a jetty at dusk with a red desert coastline behind him",
  },
};

/** Pictures for how a lead came in, shown under its channel's heading. A scene
 *  without a file shows no picture. */
export const SCENES: Record<SceneId, { file?: string; caption: string }> = {
  sigint: { file: "sigint.jpg", caption: "SIGINT intercept" },
  osint: { file: "osint.jpg", caption: "Link analysis" },
  humint: { file: "humint.jpg", caption: "HUMINT" },
  // Open war: what the houses do is on every channel.
  newscast: { file: "newscast.jpg", caption: "On the news" },
  // Notices from the laboratory and the workshops.
  lab: { file: "lab.jpg", caption: "Laboratories" },
  workshop: { file: "workshop.jpg", caption: "Workshops" },
  // How a team got in: a tactical team jumps from our jet, anyone else comes through an airport.
  freefall: { file: "arrive-freefall.jpg", caption: "Free fall" },
  rooftop: { file: "arrive-rooftop.jpg", caption: "Rooftop landing" },
  passport: { file: "arrive-passport.jpg", caption: "Passport control" },
};

/** Who speaks in a dispatch (GameEvent.speaker): the cardinal, an advisor or a bloodline's elder. */
export const personById = (id: string | undefined): Person | undefined =>
  id === CARDINAL.id
    ? CARDINAL
    : id === "science" || id === "engineering"
      ? ADVISORS[id]
      : id
        ? ELDERS[id]
        : undefined;

/** We learn who leads a line as we climb it: their name with the first page (knowledge 20), their story with the second. */
export const ELDER_NAME_INTEL = 20;
export const ELDER_BIO_INTEL = 40;
