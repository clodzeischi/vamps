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
  /** What the Order knows of them, once it knows enough (the second page of the chronicle): who they
   *  were, their turning, what they have done since and where they stand now, in paragraphs
   *  split by a blank line. The woman who turned them is never named (the Perfecti strain does that). */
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
    bio: "Josiah Ashgrove was a deacon at Bristol who, like many English dissenters of his generation, left the Church of England for the Dutch Republic, where Separatist congregations could worship openly. By the mid-1630s he served the English Separatist congregation at Amsterdam. Reports to the nuncio at Brussels place a woman of the Languedoc among that congregation in the same years (see Archives II). Ashgrove was turned there in 1636 and sailed for the Massachusetts Bay Colony before the year was out.\n\nHe took land at Ipswich, where the house's first deaths are recorded (see Origins), and the family's fortune grew with the country: land in the colonial period, railroads in the nineteenth century, newspapers in the twentieth. Since the Second World War it has been held through the Ashgrove Foundation, of which he is the non-executive chairman under a succession of names. The Foundation has paid for hospital wings named after at least nine state governors whose campaigns it also funded, and it has not lost a lawsuit on record.\n\nAshgrove has travelled to Europe twice in the last century, both times to the south of France. The Foundation has made regular payments to a private bank in Geneva held by the Perfecti that no business it declares accounts for. Detainees say he refers to the woman who turned him only as 'our benefactress'. Assessment (moderate confidence): he still regards himself as in her debt.",
    reveal:
      "And so you have found my home. Let me give you a quick tour. Over here are the preserved remains of the last one to visit. Let's not drag this out.",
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
    bio: "Inés Quispe Sisa was born at Potosí, in the Spanish viceroyalty of Peru, about 1575, the daughter of an Inca noblewoman and a Spanish mine owner. In about 1585 her father settled his debts by handing her to a foreign woman who had come up from Lima with the silver trade. The woman raised her as a daughter rather than a servant: the Jesuit letters from Potosí describe the girl dressed and educated as one, and note that over thirty years the daughter aged and the woman did not (see Archives II).\n\nInés knew what the woman was from childhood and refused to be turned for some thirty years. She agreed about 1620, a widow of about forty-five, and from 1621 she is no longer seen by day. The line she founded is first documented among the Cerro Rico mines in the same decade. Church authorities interred her three times over the following three centuries; each time she returned (see the Dominican archive, Lima).\n\nThe line's wealth has always come from mining. It holds concessions from Colombia to Patagonia, and its personnel are concentrated wherever it does.\n\nOf the elders, she is assessed to be the closest to the woman who turned her. Two detainees describe letters between them several times a year, carried by hand, and a portrait of the woman kept in her household. Neither detainee had seen the woman or knew her name.",
    reveal:
      "Three times your Church put me in the ground. Three times. You may die quickly today, but your families will not have it so easy.",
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
    bio: "Agnes of Toulouse was a weaver's daughter at Toulouse, in a trade so closely tied to the Cathar church that 'weaver' was a common byword for a heretic. At nineteen she received the consolamentum, the Cathars' one sacrament, and became one of the Perfect, the church's ordained ministers, who gave up property, marriage and meat. For some twenty years she preached in the Lauragais, the farming country between Toulouse and Carcassonne, while the Albigensian Crusade and then the Inquisition broke the Cathar church around her.\n\nIn 1243 she was among the Perfect who took refuge in the hilltop castle of Montségur. It surrendered in March 1244 after a ten-month siege, and more than two hundred Perfect who would not recant were burned at the foot of the hill. Agnes was among the condemned. She is the only one of them known to be alive.\n\nSince then she has kept to the Languedoc and to the families who sheltered the Perfect after the siege (see The Fournier register). There is no recorded instance of her feeding. Over seven centuries her line has become an institution rather than a predator, with banks, a clinic and heritage foundations, and every action of hers on record is deliberate and unhurried. She has been hostile to the Church, without exception, since 1244.\n\nThe other houses defer to her. Detainees from three of them speak of her with a respect they show no one else, and no line is known to have acted against the Perfecti's interest. Why they defer is not established.",
    reveal:
      "Did you ever ask your Cardinal where vampires came from? I have nothing else to say to you.",
    prompt: "",
  },
  sahel: {
    id: "sahel",
    bloodline: "sahel",
    name: "Zahra of Taoudenni",
    short: "Zahra",
    title: "The Salt Queen of the Sahel Brood",
    portrait: "zahra.jpg",
    bio: "Zahra ran salt caravans across the Sahara in the 1340s, when slabs cut at the mines of Taghaza, in the desert north of Timbuktu, were carried south to the markets of the Mali empire. About 1340 she was turned on the Timbuktu road by a woman travelling with a Majorcan trader (see Archives II).\n\nWhen the Taghaza mines were abandoned at the end of the sixteenth century, the trade moved to Taoudenni, and Zahra moved with it; the name she is known by dates from then. She has built the brood as she built her caravans. She selects and breeds thralls for endurance as she once bred camels, and the brood grows slowly and is hard to wear down.\n\nIts holdings follow the old routes: transport, mining and the security that guards them, from the Maghreb to the Cape.\n\nShe is the eldest of the five lesser elders by nearly three centuries. Brood detainees place only one figure above her: a woman from the north, whom they do not name, and whose envoys Zahra receives standing.",
    reveal:
      "Tread carefully, young Inquisitor. For you are treading on the bones of your predecessors.",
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
    bio: "Shen Wuyou was a secretary in the Embroidered Uniform Guard, the Ming emperors' secret police, in the 1570s. About 1577 he was turned by a European woman who had come to Macau, then a new Portuguese trading post on the Chinese coast, aboard a Portuguese ship (see Archives II).\n\nHe has served every Chinese government since, never under his own name: the Ming, the Qing, the Republic and the People's Republic. The Court grew as he did, through clerks, registries and permit offices rather than force. Its compartmentation is deliberate, and it is the hardest of the six lines to collect on.\n\nShen does not meet his own subordinates and is not known to have met any other elder. Once a year a summary of the Court's reporting leaves for Europe in a diplomatic bag; the one copy we hold was addressed to a notary in Toulouse. Assessment (moderate confidence): he reports to the woman who turned him as his own people report to him.",
    reveal:
      "I always found humans in this line of work facinating. I've been doing this for almost half a millenium. Yet despite your short time here, you did a great job finding me.",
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
    bio: "Cornelis Vos was an under-merchant, a junior trading officer, of the Dutch East India Company (VOC). He was turned at Amsterdam in 1640 while waiting to sail, in the same circle where Josiah Ashgrove had been turned four years before (see Archives II).\n\nIn 1641 his ship was wrecked on the southern coast of New Holland, as the Dutch called Australia. Of the 190 aboard, a few dozen reached Batavia in the ship's boats and spoke of him afterwards with fear. Vos stayed on the coast and is not recorded again for more than a century. Those decades in the sun are assessed to account for his line's daylight tolerance, the highest of the six.\n\nThe Kin's holdings followed British settlement: pastoral stations, ports and pearling.\n\nThe Kin were cut off from Europe longer than any other line, and contact was restored only in the nineteenth century, through the wool trade with London. Vos has had no dealings with House Ashgrove, his sister line, but detainees from both describe the same loyalty: to a woman neither house names.",
    reveal:
      "Welcome to my part of the world, mate. Hope you brought some sunscreen. Oh, worry not, I'll put you in the ground soon enough.",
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
