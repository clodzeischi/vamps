// What the Order learns about each bloodline as it climbs the network: one
// entry per raid, snatch or questioning (the Bloodlines screen's chronicle;
// sim/intel/networks.ts knowledgeOf, LORE_STEP a page). The first: the line's
// history and its elder's name; the second: the elder (their bio, from
// people.ts); then how the line works today, a secret, and at 100, when the
// lair is found, where the elder sleeps. The 100 entry never names a city.
import { ELDERS } from "./people";

export const LORE_STEP = 20;

interface LoreEntry {
  /** Knowledge (0..100, LORE_STEP a page) at which it's revealed. */
  at: number;
  title: string;
  text: string;
}

const elder = (id: string): LoreEntry => ({
  at: 40,
  title: ELDERS[id]!.title,
  text: ELDERS[id]!.bio,
});

export const LORE: Record<string, LoreEntry[]> = {
  ashgrove: [
    {
      at: 20,
      title: "Origins: Massachusetts Bay",
      text:
        "Parish burial registers from Ipswich record eleven deaths from 'wasting fever' among indentured servants on a single farm between 1648 and 1651; " +
        "the farm was held by the Ashgrove family. Colonial and Wampanoag mortality figures for King Philip's War (1675–76) show an excess we cannot attribute to the fighting. " +
        "Of the nineteen hanged at Salem in 1692, the court transcripts show seven described night visitors consistent with thrall behaviour before they were accused. " +
        "Assessment (moderate confidence): the house steered the accusations to remove witnesses. Several Boston families have married into the house since; most members are assessed to be unwitting.",
    },
    elder("ashgrove"),
    {
      at: 60,
      title: "Current structure: the Foundation",
      text:
        "The house operates through the Ashgrove Foundation: three hospital groups, blood banks in four states, a private medical school, and controlling stakes in two regional media companies. " +
        "Seized correspondence shows editorial pressure applied to at least fourteen missing-person stories since 2015. " +
        "Pattern: the house prefers to control coverage rather than kill witnesses. Expect legal and media responses before violent ones.",
    },
    {
      at: 80,
      title: "Internal division",
      text:
        "Interrogation of two captured thralls and one intercepted call indicate a faction in Texas and Florida pressing the house to operate openly. " +
        "Two of its leaders have not been seen since a family meeting in 2019; one source states they were walled into the family vault on the Patriarch's order. " +
        "Assessment: the dispute makes the house less predictable and more prone to operational errors. Both are exploitable.",
    },
    {
      at: 100,
      title: "Location of the Patriarch",
      text:
        "Sources agree he rotates between properties and never uses the same bed on consecutive days, with one exception: on the anniversary of his turning he returns to the first house he built in America, " +
        "and the line concentrates its security there. Every network thread we hold now converges on that address.",
    },
  ],
  huaca: [
    {
      at: 20,
      title: "Origins: Potosí",
      text:
        "The line is first documented at Potosí in the 1620s, among the forced labour drafts (mita) sent to the Cerro Rico mines, where deaths ran to tens of thousands. " +
        "Mine ledgers show losses on night shifts well above day shifts for the same galleries. " +
        "'Huaca' is Quechua for a sacred place or object, including an ancestor kept, fed and consulted. Captured members use the term for their elder.",
    },
    elder("huaca"),
    {
      at: 60,
      title: "Current structure: mining concessions",
      text:
        "The line holds mining concessions from Colombia to Patagonia through holding companies in Panama and Lima, and owns the private security firms that guard them. " +
        "Underground disappearances are logged as accidents; the operating company settles with families quickly and above the usual rate. " +
        "Two parish priests who raised the matter with their bishops were reassigned within the year.",
    },
    {
      at: 80,
      title: "Archive: three burials",
      text:
        "The Dominican archive in Lima holds reports of three interments of the same subject: 1661, 1780 and 1932. Each describes consecrated ground and a coffin lined with silver, " +
        "and each records her reappearance, sooner each time. The 1932 report adds that the silver burned her. It gives no duration. " +
        "Relevance: silver has a measurable effect on this line. Duration and dose unknown.",
    },
    {
      at: 100,
      title: "Location of the elder",
      text:
        "She is moved, not housed. Her household carries her, seated and wrapped, following the practice for the mummified Inca rulers, and attends her as if she were awake. " +
        "The bundle's resting place is the line's command centre. We have that location.",
    },
  ],
  carcassonne: [
    {
      at: 20,
      title: "Origins: Montségur, 1244",
      text:
        "In March 1244 crusader forces burned more than two hundred Cathar Perfect at the foot of Montségur. The inquisitors' register lists the dead by name. " +
        "Depositions taken that summer, held in the Apostolic Archive, describe prisoners surviving fatal wounds, refusing food and sickening in daylight. " +
        "The register does not account for a small number of the condemned. Assessment: the Perfecti line descends from those survivors.",
    },
    elder("carcassonne"),
    {
      at: 60,
      title: "Current structure: Lyon, Turin, Geneva",
      text:
        "The Perfecti do not take victims on the street as the younger lines do. Their holdings are institutional: two private banks, a clinic outside Geneva, and foundations funding heritage restoration across southern France. " +
        "That standing gives them access to ministries and to the Curia. Expect our operations in Europe to meet official obstruction before they meet force.",
    },
    {
      at: 80,
      title: "Intent",
      text:
        "Assessment (high confidence, from two interrogations and her own correspondence): her objective is not territory. She wants a public confession from the Church: a pope at Montségur acknowledging what was done there. " +
        "Every operation of hers we have traced serves that end. She will sacrifice assets to protect it.",
    },
    {
      at: 100,
      title: "Location of the elder",
      text:
        "She is on Montségur itself, in a chamber cut into the rock below the castle before the siege. The ruin above is open to tourists. " +
        "Thermal and acoustic survey confirm occupied space beneath it.",
    },
  ],
  sahel: [
    {
      at: 20,
      title: "Origins: the salt routes",
      text:
        "The brood is first traced to the trans-Saharan salt trade in the fourteenth century. Caravan records from Timbuktu and Taoudenni list drivers lost on night stages at rates far above other routes. " +
        "Tuareg drivers had a term for riders who joined a caravan after dark and were gone by morning. The term is still in use on the same routes.",
    },
    elder("sahel"),
    {
      at: 60,
      title: "Current structure: transport and security",
      text:
        "The brood owns haulage firms, mine security contractors and a share of the armed groups that tax migrant routes. " +
        "It feeds where deaths go unrecorded: convoys, camps, mining towns. Local casualty figures in those areas are unreliable and cannot be used to track it.",
    },
    {
      at: 80,
      title: "Thrall physiology",
      text:
        "Medical examination of four captured thralls: all older than their papers state by twenty to forty years, with no corresponding decline. Members can go several weeks without feeding. " +
        "The trade-off is replacement: the brood is slow to turn new thralls. A destroyed nest is not replaced for years.",
    },
    {
      at: 100,
      title: "Location of the elder",
      text:
        "She is held in the cellars of a merchant's house at the old terminus of her caravans, behind walls of cut salt block. " +
        "No member of this line has previously been found in so dry a site, which is why it went unsearched. We have the address.",
    },
  ],
  jade: [
    {
      at: 20,
      title: "Origins: the Silk Road",
      text:
        "The Court claims descent from a Perfectus who travelled the Silk Road in the thirteenth century; the records place its beginning at Macau in the 1570s. The Court's name comes from the imperial seal room, where its first thralls served as clerks. " +
        "It has placed members inside every Chinese state since the Ming, and survived each change of government.",
    },
    elder("jade"),
    {
      at: 60,
      title: "Current structure: the bureaucracy",
      text:
        "The Court operates through administrative posts: ministries, permit offices, customs, civil registries. Its thralls are career civil servants. " +
        "Where it is active, expect our visas to be delayed, our shipments held for inspection, and our people placed under surveillance by personnel who are not police.",
    },
    {
      at: 80,
      title: "Reporting system",
      text:
        "Shen does not meet subordinates. Every thrall files a written report daily, and he reads all of them. Falsifying a report is the only offence the Court punishes with death. " +
        "Vulnerability: the Court acts on what its own reports say. Planted reporting will be believed.",
    },
    {
      at: 100,
      title: "Location of the elder",
      text:
        "He is in an archive beneath a government building, absent from the building's registered plans. It holds six centuries of the Court's reporting. " +
        "The single entrance has no external handle.",
    },
  ],
  nullarbor: [
    {
      at: 20,
      title: "Origins: the Nullarbor Plain",
      text:
        "The Kin take their name from the Nullarbor Plain: limestone, no trees, no surface water. Police records list stockmen, prospectors and itinerant workers missing on the plain " +
        "steadily for two hundred years; each case was closed as exposure. Re-examination of the files places most disappearances within a day's travel of Kin-held stations.",
    },
    elder("nullarbor"),
    {
      at: 60,
      title: "Current structure: stations and pearling",
      text:
        "The Kin hold pastoral leases covering several million hectares, a pearling fleet, and contract labour for the mining camps between them. " +
        "Police presence across those areas is minimal. A worker who goes missing is recorded as having left the job.",
    },
    {
      at: 80,
      title: "Daylight tolerance",
      text:
        "The Kin tolerate daylight better than any other line, at a cost: exposure causes slow burns, which they treat with immersion in salt water. " +
        "Captured thralls carried sea water in steel flasks. Members are not found far from the coast for long. Inland pursuit favours us.",
    },
    {
      at: 100,
      title: "Location of the elder",
      text:
        "He is in a room built from the timbers of his own wrecked ship, moved inland and installed beneath a house near the sea. " +
        "The ship's bell is mounted over the entrance. Treat it as an alarm.",
    },
  ],
};
