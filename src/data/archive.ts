// The Archive's write-ups of the lore topics (docs/design/story.md, "Elders and chronicles";
// docs/design/research.md). A topic's report keeps its findings short and points here for the
// full record. Records read as records: dated, sourced, with stated confidence, no flourishes.

import type { Classification } from "./research";

export interface ArchiveFile {
  /** The file's subject line, under the topic's name. */
  subject: string;
  /** Its marking, if not the topic's own (a public topic's file can hold the Order's secrets). */
  classification?: Classification;
  paras: { head: string; text: string }[];
}

export const ARCHIVE: Record<string, ArchiveFile> = {
  "field-medicine": {
    subject: "The bite: the Order's medical practice, 1244 to the present",
    classification: "cdf",
    paras: [
      {
        head: "Sources",
        text: "The infirmarers' notebooks of the Inquisition's houses at Toulouse, Carcassonne and Rome, 1251–1790, held in the Apostolic Archive; the Order's medical case files, 1946 to the present; the trauma reviews conducted for Advanced Trauma I. The early notebooks are practical and unsigned; none attempts an explanation.",
      },
      {
        head: "The course",
        text: "A bite carries the virus into the wound. Untreated, it does not turn the victim: it kills them. The tissue round the bite dies first, then the infection settles into the blood and the body wastes over months or, in a strong subject, years, in a course the physicians compare to untreated HIV. The parish registers' 'wasting fever' and 'slow consumption' in places a house has fed are, in our assessment, largely this.",
      },
      {
        head: "The practice, 1251–1790",
        text: "The infirmarers learned by losing patients. From 1251 the notebooks prescribe that a bite be cut out to clean flesh and cauterised within the day; from the 1370s, that the bitten be kept apart and bled. Survival among those treated on the first day is recorded as 'most'; among those treated on the third, 'few'. The rule of the first day was kept for five centuries without anyone knowing why it worked.",
      },
      {
        head: "The practice now",
        text: "Since 1988 the Order's physicians have adapted the post-exposure regimens developed against HIV: a course of antiretrovirals begun within seventy-two hours, with excision of the wound where it can be done. Begun on the first day, the regimen clears the infection in every case on file since 2004. Begun after the third, it slows the disease and does not stop it.",
      },
      {
        head: "Assessment",
        text: "The Order has treated the bite for eight centuries and has understood it for less than one. The risk to a bitten operative is now low, provided treatment begins at once. Recommend that every team carry the first doses, and that no bite, however slight, go unreported.",
      },
    ],
  },
  "thrall-dependence": {
    subject: "Familiars and thralls: the people a house keeps",
    classification: "opv",
    paras: [
      {
        head: "Sources",
        text: "Interrogations of thralls and familiars held by the Order, debriefs of freed thralls, and documents recovered from nests on three continents. The terms are the houses' own, as the detainees use them.",
      },
      {
        head: "Familiars",
        text: "Every house keeps people round it who are not of the blood: drivers, cleaners, guards, the homeless and the indebted taken in off the street. The houses call them familiars. Most are not servants but stock. They are kept fed and housed to be fed on, and when one is used up another is found. Detainees describe it without emotion; several did not know the word for what they were until we told them.",
      },
      {
        head: "Thralls",
        text: "A familiar who proves useful (a lawyer, a nurse, a policeman, someone with a key) is worth more alive than as food, and is made a thrall. The house gives them a little of its blood on a schedule. The blood carries the same opioid-like peptides as the bite: the thrall is dependent within weeks, and stays loyal to the supply. The dose is too small to turn them, and nobody tells them so.",
      },
      {
        head: "What they hope for",
        text: "Most thralls believe they will be turned in time, as a reward. Of the forty-two thralls the Order has questioned, three knew of a thrall who had been. The houses keep the promise alive because it costs them nothing.",
      },
      {
        head: "Assessment",
        text: "A thrall is a dependent, not a believer, and the promise that holds them is mostly a lie. Both are levers. Recommend that interrogators use the withdrawal and, when the moment is right, the truth about the promise.",
      },
    ],
  },
  provirus: {
    subject: "Conversion: how a person becomes one of them",
    classification: "opv",
    paras: [
      {
        head: "Sources",
        text: "The Provirus sequence; interrogations of two vampires and eleven thralls; the infirmarers' notebooks (see Advanced Trauma I); the inquisitors' records of the rite, 1244–1330.",
      },
      {
        head: "What it takes",
        text: "The bite infects but does not convert. A convert drinks a small quantity of a vampire's blood, enough to carry the virus in quantity into the gut and the blood together. In most people the infection then runs the course a bite does, only faster, and kills within weeks. In a few it stops killing, and within a month the body is remade: the repair, the hunger, the skin.",
      },
      {
        head: "The rite",
        text: "Every conversion we have a record of, from the inquisitors' depositions to our own detainees, was preceded by a rite: a defiled form of the consolamentum, the Cathars' one sacrament, with blood in place of the laying-on of the Gospel. The houses treat it as the conversion itself. It is not. Nothing in the rite acts on the virus. It is a ceremony of belonging, and a misdirection to anyone who studies them from outside.",
      },
      {
        head: "The elder decides",
        text: "Both vampires questioned state, separately and without prompting, that whether a convert lives is the elder's choice and nobody else's. The record bears them out: every documented conversion took place in the elder's presence, and every convert who drank without the elder's leave died of it. The two guards of Montségur were bitten, not chosen, and died as the bitten do.",
      },
      {
        head: "The mechanism",
        text: "Unknown. The provirus carries a region that switches it from destroying the host to remaking it, and something from outside throws the switch. The laboratory's working hypothesis is a signalling molecule the elder gives off in sweat or on the breath, in the same family as the scent that carries domination. No such molecule has been isolated. Confidence in the hypothesis: low.",
      },
      {
        head: "Assessment",
        text: "A house can grow only as fast as its elder chooses and can feed. Killing the elder does not only destroy the house; it ends its ability to make more of its kind. Recommend that the search for the elder's signal continue, and that elders, not their vampires, remain the Order's targets.",
      },
    ],
  },
  "archives-1": {
    subject: "The Montségur depositions, 1244–1246",
    paras: [
      {
        head: "Sources",
        text: "The depositions of the Montségur garrison, taken by the inquisitor Ferrer at Carcassonne in the spring and summer of 1244 and copied into the Doat collection in the 1660s; the register of Bernard de Caux and Jean de Saint-Pierre, Toulouse, 1245–46; letters of the archbishop of Narbonne to the Curia, 1244. Originals and copies read from the Apostolic Archive's digitised Languedoc fonds.",
      },
      {
        head: "The siege",
        text: "The castle held from May 1243 to March 1244. Its garrison agreed terms on or about 2 March: a truce of fifteen days, the garrison to go free, the Perfect to be burned unless they recanted. None recanted. On 16 March more than two hundred were burned in a palisade at the foot of the hill. The register lists them by name.",
      },
      {
        head: "The count",
        text: "The register names 224 condemned. The seneschal's account for the burning, which paid the guards by the body, counts 218. Two guards of the palisade depose separately that in the smoke of the evening some of the condemned walked out through the far side, and that they did not stop them; one names a woman of Toulouse. Ferrer's margin reads 'de fugitivis, postea'. Nothing follows.",
      },
      {
        head: "The condition",
        text: "Seven depositions describe Perfect in the last weeks of the siege who survived wounds the deponents call mortal: a crossbow bolt through the body, a skull broken by a stone from the trebuchet. The same Perfect refused food, would not stand in the sun, and were tended at night. Two of the guards of the palisade fell ill with a fever within the month; the register of Bernard de Caux records that both were burned as relapsed heretics in 1245. The archbishop's letter asks that 'the matter of the guards' be kept from the legate.",
      },
      {
        head: "Assessment",
        text: "We assess with high confidence that the condition the deponents describe is the one we face, and with moderate confidence that it left Montségur with those who walked out of the palisade. The fever in the guards indicates it passes by blood or by a wound. The Church of 1244 recognised something it could not explain and chose not to record it further. The records cannot take us further; a tissue sample can.",
      },
    ],
  },
  "archives-2": {
    subject: "The founding of the lines, 1244–1641",
    paras: [
      {
        head: "Sources",
        text: "Nuncios' reports and missionaries' letters in the Apostolic Archive, the Jesuit annual letters (litterae annuae) of the Japanese, Peruvian and Flemish provinces, the Propaganda Fide's early files, and the private papers of two confessors to Genoese banking families. Every account below is a single source unless stated, and most were filed as curiosities.",
      },
      {
        head: "Majorca and the salt road, c. 1340",
        text: "A confessor's report from Palma, 1334, concerns a Jewish chart-maker's household that sheltered 'a Provençal woman who did not age' and sent her south with traders bound for Mali. Two letters from Sijilmasa in the 1340s describe the same signs among the salt caravans out of Taghaza. Low to moderate confidence.",
      },
      {
        head: "Macau, c. 1575",
        text: "A Jesuit letter from Macau, 1577, describes a European woman who came on a Portuguese carrack without being entered as a passenger, kept to her lodging by day, and was received by an officer of the Ming Embroidered Uniform Guard. The Court's own claim of a thirteenth-century founder on the Silk Road appears in no record we hold. Moderate confidence.",
      },
      {
        head: "Potosí, c. 1620",
        text: "The Jesuit letters from Potosí, 1586, report a foreign woman who came up from Lima with the silver, her passage paid through a Genoese bank's agent there, and who took a mine owner's mestiza daughter, about ten years old, in settlement of his debts. Letters over the next thirty years describe the girl living in the woman's house as her daughter, dressed and educated as one; the daughter aged and the woman did not. From 1621 the daughter, by then a widow of about forty-five, is no longer seen by day. She is the widow the letters of the next century describe as buried three times. Moderate confidence.",
      },
      {
        head: "Amsterdam, 1636–40",
        text: "Reports to the nuncio at Brussels concern the English Separatist congregation at Amsterdam and 'a woman of the Languedoc' received among them. A deacon of Bristol in the congregation sailed for New England in 1636. A Jesuit letter from Batavia, 1642, reports that an under-merchant who had frequented the same house was lost with his ship on the Southland coast the year before, and that survivors of the wreck 'spoke of him afterwards with fear'. High confidence in the Dutch link; moderate in the rest.",
      },
      {
        head: "Assessment",
        text: "We assess with moderate confidence that five lines besides the Perfecti were founded on four continents within four centuries, each where trade already ran. In every account a woman of the Languedoc is present when a line begins. We cannot yet say whether it is one woman. None of the lines lies within Padova's reach.",
      },
    ],
  },
  "fournier-register": {
    subject: "The register of Jacques Fournier, Pamiers, 1318–1325",
    paras: [
      {
        head: "Sources",
        text: "The register of Jacques Fournier, bishop of Pamiers and later Pope Benedict XII (Vatican Library, Vat. Lat. 4030): 578 interrogations of 114 people over seven years, in the Latin of his notaries. Read in full against the Montségur depositions (Vatican Digital Archives I) and modern land registers of the Ariège.",
      },
      {
        head: "The households",
        text: "Fournier questioned the last believers of the upper Ariège, village by village: Montaillou, Prades, Ax, Tarascon. He was thorough. The register records who sheltered the Perfect, who fed them, who carried messages, and who married whom, back to the generation of the siege. Forty-one households are named as having sheltered Perfect after 1244.",
      },
      {
        head: "The signs",
        text: "Eleven depositions describe a 'good lady' from Toulouse who visited at night, did not eat, and was received by the same families in 1300 as in their grandparents' time. Three deponents say she was at Montségur. Fournier records the statements without comment. He did not, as far as the register shows, look for her.",
      },
      {
        head: "The families today",
        text: "Of the forty-one surnames, twenty-six are on the same farms or in the same communes today, by the land registers. Several of those families have members in the regional administration, the gendarmerie and the diocese. We assess with moderate confidence that she has drawn on these families for seven centuries: as shelter, as couriers and as eyes.",
      },
      {
        head: "Assessment",
        text: "The families are a network older than any of her houses, and not every member of it knows what it serves. Some will talk to us. Others will report the approach to her. HUMINT officers should treat every approach as known to her within a week.",
      },
    ],
  },
  // The tree, once her strain is read (it was the Family Tree topic before the rework).
  "perfecti-strain": {
    subject: "The phylogeny of the six lines",
    paras: [
      {
        head: "Sources",
        text: "The elders' sequences of House Ashgrove, the Huaca Line, the Sahel Brood, the Jade Court and the Nullarbor Kin (the Provirus), the Perfecti strain from Agnes of Toulouse's tissue, and every house analysed from its vampires' samples. Analysed by our laboratories with standard molecular-clock methods, calibrated on the dated splits the Archives give.",
      },
      {
        head: "The tree",
        text: "All six lines share one ancestral copy of the provirus. Counting the mutations back, the copies meet in a single infection dated to 1244, with a margin of a few years. The tree has no inner branches. Each house's copy comes straight off the root, at a different date: the Sahel Brood around 1340, the Jade Court around 1575, the Huaca Line around 1620, and Ashgrove and the Nullarbor Kin within a few years of each other around 1636–40, which is why those two are near-identical.",
      },
      {
        head: "The root",
        text: "The ancestral copy is not reconstructed from a population but from one individual: its variants are those of a single host, and Agnes of Toulouse's own sequence differs from it by fewer mutations than any other. There is no trace of an older host. We assess with high confidence that the provirus arose in her, by a mutation of a common human retroviral element, in the spring of 1244.",
      },
      {
        head: "What it means",
        text: "No house was founded by another. Every elder's copy is a direct copy of hers, and conversion needs an elder's leave (see The Provirus): she turned each of them herself, in person, across four centuries and four continents. The houses are not allies who chose her; they are her converts. Her strain's genes are in every one of them, and a weapon built against the root may be adapted to the branches.",
      },
      {
        head: "Assessment",
        text: "The war has one origin. We assess with high confidence that destroying Agnes of Toulouse will not end the other lines, but that no understanding of them is complete without her sequence. Her own strain, now whole, is the means of ending her.",
      },
    ],
  },
};
