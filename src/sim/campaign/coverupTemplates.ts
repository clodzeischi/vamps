// The cover-up offers (docs/design/covert.md): each a situation to deal with, what it takes (operatives, days, money), what it weighs (aptitudes), the hints that tell the player who to send, and what it buys back.
import { type JudgedTemplate } from "../intel/judged";

interface Template {
  id: string;
  title: string;
  /** Money range ($). */
  cost: [number, number];
  days: [number, number];
  agents: number;
  /** Secrecy restored on success (routine; scaled by tier). */
  gain: [number, number];
  /** Only offered when there has been recent noise. */
  needsHeat?: number;
  success: string;
  fail: string;
  backfire: string;
  /** Agents' work: readings of the situation and tiers (sim/intel/judged.ts). */
  judged?: JudgedTemplate;
  /** Money and contacts only: the text as it stands. */
  text?: string;
}

// Hint vocabulary (docs/design/covert.md, "Judged events"): faith is grief, guilt,
// fear for a soul, confession, and nerve: a scene few could stay in, a grieving
// family, a victim in withdrawal from the bite, a body that is not dead; insight is a story that shifts, an offer too
// good, a motive; tradecraft is cameras, locks, records, being watched;
// combat is hard men, muscle, threats, someone who only respects strength.
// Tiers: easy is careless or half-convinced, hard is wary or burned before,
// very hard is a professional, a crisis, someone already watching.
export const TEMPLATES: Template[] = [
  {
    id: "terror",
    title: "Attribution to a cell, {city}",
    cost: [200_000, 325_000],
    days: [5, 7],
    agents: 1,
    gain: [5, 7],
    needsHeat: 3,
    judged: {
      text: "Authorities in {region} have no explanation for the incident in {city}. A senior security official has offered to attribute it to a radical cell whose members are already dead. He will deal only with one of our people in person.",
      variants: [
        {
          weights: { insight: 1 },
          hint: "He talks freely, but his price has risen at each contact, his account of who else is involved keeps changing, and he keeps asking who else knows.",
          why: "He never intended to deliver. A closer read of him at the first meeting would have shown it.",
        },
        {
          weights: { faith: 0.7, insight: 0.3 },
          hint: "He attends Mass and has not slept properly since he saw the morgue photographs. He wants assurance that he is doing the right thing.",
          why: "He needed moral cover more than money. Someone he could confide in might have kept him in line.",
        },
        {
          weights: { combat: 0.7, tradecraft: 0.3 },
          hint: "His deputy leaks to the opposition, and he will not act while the deputy is talking. The deputy is a former boxer who takes a warning only from someone who could back it up, and he must not learn who gave it.",
          why: "The deputy was not deterred. It needed someone whose warning he would have taken seriously.",
        },
      ],
      tiers: {
        routine: "",
        hard: "He has been burned on arrangements like this before and trusts no one.",
        "very-hard":
          "A journalist has called the nunciature twice about the incident, and the minister is watching the official closely.",
      },
    },
    success:
      "The minister announced the attribution on the evening news. The cell is now the official explanation, and the case is closed.",
    fail: "The official took the money and did not follow through. The incident remains unexplained; no inquiry has turned toward us.",
    backfire:
      "The official recorded the meeting. Extracts reached a journalist, who is now asking about a militant religious order.",
  },
  {
    id: "evidence",
    title: "Evidence room, {city}",
    cost: [25_000, 55_000],
    days: [2, 4],
    agents: 2,
    gain: [1.5, 3],
    judged: {
      text: "A police evidence room in {city} holds a shirt stained with blood that will not type as human. It must be replaced with one stained with ordinary blood before the lab collects it.",
      variants: [
        {
          weights: { tradecraft: 1 },
          hint: "The room is in the basement of the central station: one door, one camera, a sign-in book.",
          why: "The task was entry and exit without trace. It needed a quieter approach.",
        },
        {
          weights: { insight: 0.7, tradecraft: 0.3 },
          hint: "The property clerk has debts he lies about, and his story changes each time he is asked. He wants something he has not said; find it and he may let us in.",
          why: "The clerk was the way in, and we misjudged him.",
        },
        {
          weights: { combat: 0.6, tradecraft: 0.4 },
          hint: "It goes to the lab tonight by courier van. The courier was robbed last year, now carries a baton, and uses it.",
          why: "The courier resisted and kept the bag. It needed someone who could have restrained him without injury.",
          fail: "The courier kept the bag, and the sample reached the lab. The report has not yet been read closely.",
        },
      ],
      tiers: {
        easy: "The station is on holiday staffing, and those on duty are not paying attention.",
        routine: "",
        hard: "Internal affairs has the station under review, and procedures are being followed to the letter.",
        "very-hard": "A federal team has taken the case and controls access to its evidence.",
      },
    },
    success:
      "The exchange was not detected. The lab report reads: human, type O. The case is closed.",
    fail: "The sample was moved before we reached it and is out of reach. Exposure depends on how closely the report is read.",
    backfire: "Our people were seen. Police are asking who wanted the shirt.",
  },
  {
    id: "editor",
    title: "Pending story, {city}",
    cost: [60_000, 110_000],
    days: [2, 3],
    agents: 1,
    gain: [1.5, 3],
    judged: {
      text: "A reporter in {city} is close to filing a story on drained bodies and an unnamed church order. Her editor owes the diocese a favour.",
      variants: [
        {
          weights: { insight: 1 },
          hint: "He opens with demands he does not mean, claims a second source he may not have, and will test whether we can deliver what we offer.",
          why: "He called our bluff. A better read of him would have found what he would settle for.",
        },
        {
          weights: { faith: 0.7, insight: 0.3 },
          hint: "He was raised in the Church. The draft disturbed him more than he admits, and he has not slept well since reading it.",
          why: "He wanted to be persuaded it was nothing. It needed someone whose conviction he could rely on.",
        },
      ],
      tiers: {
        easy: "He considers the story weak and is looking for a reason to drop it.",
        routine: "",
        hard: "He values his independence and has refused bishops before.",
        "very-hard": "The paper's owners want the story run, and he answers to them.",
      },
    },
    success: "The story was dropped. The reporter has been reassigned to the business desk.",
    fail: "The editor declined. The story ran on page nine and drew little attention.",
    backfire:
      'The editor ran a piece about the approach instead, under the headline "Who is pressuring our newsroom?"',
  },
  {
    id: "hoax",
    title: "Phone footage, {city}",
    text: "Phone footage from {city} shows a figure moving in ways a person cannot. Contacts in the visual-effects trade can release a dozen convincing fakes of the same clip, so that the original is dismissed with them.",
    cost: [90_000, 160_000],
    days: [3, 5],
    agents: 0,
    gain: [2, 4],
    success:
      "The fakes spread widely and the original was lost among them. Online consensus is that it was a marketing stunt.",
    fail: "The fakes did not spread. The original is still circulating, though interest is falling.",
    backfire:
      "An online forensic analyst showed that the fakes were fakes and the original was not. It is being widely shared.",
  },
  {
    id: "coroner",
    title: "Death certificate, {city}",
    cost: [35_000, 70_000],
    days: [2, 4],
    agents: 1,
    gain: [1.5, 2.5],
    judged: {
      text: 'A coroner in {city} has recorded "exsanguination, cause unknown" on a death certificate. With the right approach and a reason, she could amend it to a ruptured aneurysm.',
      variants: [
        {
          weights: { insight: 1 },
          hint: "She is careful and ambitious. She will not say what she wants, and wants to know what is in it for her before she hears the rest.",
          why: "She wanted something we never identified. A better read of her would have found it.",
        },
        {
          weights: { faith: 0.8, insight: 0.2 },
          hint: "She has twice asked the hospital chaplain what could do that to a body. He had no answer.",
          why: "She needed an answer to the question she put to the chaplain, and we did not give her one.",
        },
        {
          weights: { combat: 0.7, insight: 0.3 },
          hint: "The family has hired a man to ensure the certificate stands, a former doorman who has already put a reporter in hospital. He waits outside her office daily.",
          why: "The family's man was the obstacle, and he was still outside her office when we left.",
        },
      ],
      tiers: {
        easy: "She retires next month and would rather avoid the trouble.",
        routine: "",
        hard: "She was investigated once over a report and will not take the risk lightly.",
        "very-hard": "A detective visits her office each morning to ask about this case.",
      },
    },
    success:
      "The certificate has been amended and refiled. The family is arranging the funeral and has no further questions.",
    fail: "The coroner would not amend the certificate, but has agreed to make no further comment.",
    backfire:
      "The coroner reported the approach to the police. A detective now has our cover name.",
  },
  {
    id: "witness",
    title: "Witness, {city}",
    cost: [10_000, 30_000],
    days: [1, 3],
    agents: 1,
    gain: [1, 2],
    judged: {
      text: "A woman in {city} witnessed the incident and is describing it to anyone who will listen.",
      variants: [
        {
          weights: { faith: 1 },
          hint: "She is devout and afraid for her soul. She has asked for a priest, not the police.",
          why: "She needed someone to pray with her. We sent someone who argued with her.",
          success:
            "She has stopped talking about it. She attends evening Mass daily and reports sleeping better.",
        },
        {
          weights: { insight: 1 },
          hint: "Her account changes with each telling and grows when a camera is present.",
          why: "She wanted money and attention, and we took her account at face value.",
          success:
            "She accepted a small payment and a television appearance on another subject. She no longer mentions the incident.",
        },
        {
          weights: { combat: 0.7, insight: 0.3 },
          hint: "Her boyfriend is selling her account to anyone who pays, and is not deterred by anyone smaller than he is.",
          why: "The boyfriend was doing the talking, and he did not believe we were serious.",
          success: "The boyfriend has stopped selling the story. Without him, she has gone quiet.",
        },
      ],
      tiers: {
        easy: "She is already unsure of what she saw.",
        routine: "",
        hard: "She no longer opens the door to strangers.",
        "very-hard": "A television crew has interviewed her twice.",
      },
    },
    success: "She has stopped talking about it.",
    fail: "She is still talking, though fewer people are listening.",
    backfire: "She now believes a cult is trying to silence her, and has gone to the press.",
  },
  {
    id: "records",
    title: "Hospital records, {city}",
    cost: [45_000, 90_000],
    days: [3, 5],
    agents: 2,
    gain: [1.5, 3],
    judged: {
      text: "Admissions in {city} show a cluster of anaemia cases presenting with identical puncture wounds. The records must be amended before an epidemiologist notices the pattern.",
      variants: [
        {
          weights: { tradecraft: 1 },
          hint: "The files are on the hospital server, accessed from a records office locked at 2100.",
          why: "It needed someone who could work in that office without being noticed.",
        },
        {
          weights: { faith: 0.5, insight: 0.5 },
          hint: "The head of records is a senior nun who prays over the cluster each night. She will change nothing she cannot square with her conscience, and she can tell when she is being lied to.",
          why: "She wanted the truth, or enough of it to live with. We gave her neither.",
          success:
            "Sister Agata heard us out for an hour, then recoded the cluster herself as iron deficiency.",
        },
      ],
      tiers: {
        easy: "The hospital's systems are ten years out of date and not monitored.",
        routine: "",
        hard: "The hospital was breached last year and has invested in security since.",
        "very-hard": "The health ministry has already requested the files.",
      },
    },
    success: "The records now show a cluster of iron deficiency.",
    fail: "The records were secured before we could amend them. Exposure depends on whether anyone reviews them.",
    backfire:
      "The hospital detected the intrusion, and the breach was reported in the local press.",
  },
  {
    id: "phone",
    title: "Forty seconds, {city}",
    cost: [15_000, 40_000],
    days: [1, 3],
    agents: 1,
    gain: [1.5, 3],
    judged: {
      text: "A man in {city} holds a phone with forty seconds of footage that cannot be allowed to circulate. He is offering it for sale.",
      variants: [
        {
          weights: { combat: 1 },
          hint: "He collects debts for a living and deals only with people he believes could hurt him.",
          why: "He did not take us seriously. He needed to.",
        },
        {
          weights: { insight: 1 },
          hint: "He claims there are copies, but checks the phone as if it were the only one.",
          why: "There was only one copy. A better read of him would have called the bluff.",
        },
        {
          weights: { tradecraft: 0.8, combat: 0.2 },
          hint: "He keeps it in the inside pocket of his jacket and drinks in the same crowded bar every night. A light hand could take it without his noticing.",
          why: "The job was to lift it, and we were seen trying.",
          success: "The phone was taken from his jacket in the bar. He believes he lost it.",
        },
      ],
      tiers: {
        easy: "He is careless, and usually drunk by 2200.",
        routine: "",
        hard: "He has had offers before and knows how this works.",
        "very-hard": "He travels with two associates and has a newspaper buyer on the line.",
      },
    },
    success: "The phone has been destroyed. He was paid and has nothing to show anyone.",
    fail: "He sold it to another buyer. The footage has not yet surfaced.",
    backfire:
      "The footage was posted the next morning, with a note about the people who tried to buy it.",
  },
  // Nerve (Faith as the stat's other half: steadiness where most people break). Biology, not the
  // demonic: thralls, the bite's dependence, torpor; faith is what people do, never what works on them.
  {
    id: "door",
    title: "The door, {city}",
    cost: [15_000, 35_000],
    days: [2, 4],
    agents: 1,
    gain: [1, 2],
    judged: {
      text: "A family in {city} has nailed their front door shut. Their son, missing for a month and presumed drowned, comes to it each night after midnight and asks to be let in. He is a thrall now, sent to bring the household in. Neighbours have twice called the police over the noise. One of our people must stay with the family until the visits stop.",
      variants: [
        {
          weights: { faith: 1 },
          hint: "He talks through the door about his childhood and calls his mother by name. Last night she had to be held back from opening it. She has asked for a priest to sit with her.",
          why: "It needed someone who could sit with the mother through those nights and keep her from the door. Ours could not.",
          success:
            "Our operative sat with the family for four nights, kept the mother from the door, and prayed with her when she asked. On the fifth night he did not come. The family has moved in with the mother's sister.",
        },
        {
          weights: { combat: 0.7, insight: 0.3 },
          hint: "The father's brother returned from a house down the road last week, pale and unusually helpful, and his account of where he was keeps changing. He offers to watch the door each night. He is a big man and will not leave unless made to.",
          why: "The brother was working for the same house. It needed someone who could remove him from the house and keep him out.",
          success:
            "The brother was escorted from the house and has not returned. Without help from inside, the visits stopped.",
        },
        {
          weights: { tradecraft: 1 },
          hint: "The family wants to leave, but the house is watched from across the street all night, by someone who will follow them.",
          why: "It needed the family moved without being followed. They were followed.",
          success:
            "The family left in a laundry van at midday and was not followed. The house is empty, and the visits have stopped.",
        },
      ],
      tiers: {
        easy: "The visits are less frequent, and the family thinks he is giving up.",
        routine: "",
        hard: "He has begun coming to the windows as well, and the youngest child has stopped sleeping.",
        "very-hard":
          "Last night the back door was found open at 0400. No one in the family admits to opening it.",
      },
    },
    success: "The visits have stopped. The police have closed the noise complaint.",
    fail: "The family left before we could stabilise the situation. They are repeating their account in another town, where it is not believed.",
    backfire:
      "The mother eventually opened the door. Police found the house empty, and our operative's description in every neighbour's statement.",
  },
  {
    id: "half-taken",
    title: "Surviving victim, {city}",
    cost: [10_000, 30_000],
    days: [2, 4],
    agents: 1,
    gain: [1, 2.5],
    judged: {
      text: "A night nurse in {city} was fed on and survived. She cannot describe the attack, but has told her doctor she remembers where she was taken, and the doctor has called the police. One of our people must reach her first.",
      variants: [
        {
          weights: { faith: 1 },
          hint: "She has the bite's physical symptoms, sweating and cramps, and is also dealing with severe psychological trauma. She has asked for the hospital chaplain.",
          why: "She needed someone to sit with her through the night and help make sense of what happened. Our operative failed.",
          success:
            "Our operative sat with her for three nights through the worst of the fever, and prayed with her when she asked. On the fourth morning she started eating again and asked to go for a short walk.",
        },
        {
          weights: { insight: 1 },
          hint: "The doctor is driving it. He wants a medical paper out of the case and takes her through the account each morning until she tells it his way.",
          why: "The doctor was the one to manage, and we spent our effort on her.",
          success:
            "The doctor has been persuaded the case belongs to another department, and has moved on.",
        },
        {
          weights: { tradecraft: 0.7, insight: 0.3 },
          hint: "The police take her statement on Thursday. Until then her file and the doctor's recordings are kept in an office on the ward.",
          why: "It needed the file and recordings removed before Thursday. They were still there.",
        },
      ],
      tiers: {
        easy: "Most days she cannot remember why she called anyone.",
        routine: "",
        hard: "She has stopped eating and sits awake at the window through the night.",
        "very-hard":
          "She left the ward last night and was found at 0300 walking north, barefoot and calm.",
      },
    },
    success: "She is stable. Her statement records a mugging.",
    fail: "She gave the police a statement no one could follow. It is on file, unresolved.",
    backfire:
      "She led the police to the place she described. It was empty, but there was enough there for them to start asking who else knew.",
  },
  {
    id: "chapel",
    title: "Desecrated chapel, {city}",
    cost: [20_000, 45_000],
    days: [1, 3],
    agents: 2,
    gain: [1.5, 2.5],
    judged: {
      text: "One of them fed in a chapel in {city} last night and left it as a message: the tabernacle forced, the hosts scattered, the altar covered in blood. The parish opens it for Mass on Sunday. It must be cleaned, and the remains removed, before anyone else sees it.",
      variants: [
        {
          weights: { faith: 1 },
          hint: "The priest who found it locked the door and has not spoken since. The blood is human, and there is a great deal of it. The diocese will not reopen the chapel until the rite of reparation has been said.",
          why: "It needed people who could stay in that room long enough to finish. Ours could not.",
          success:
            "Our people worked through the night, and a priest among them said the penitential rite the Church requires before a violated church can be used again. The bishop has been told only that it was vandalism, and Sunday Mass went ahead.",
        },
        {
          weights: { tradecraft: 1 },
          hint: "The sexton locks it at 1800, a patrol car passes hourly, and the woman across the road has a key and a view of the door.",
          why: "It needed people who could get in and out with the contents of the tabernacle unseen.",
        },
      ],
      tiers: {
        easy: "It is a rural chapel, and no one goes near it before Sunday.",
        routine: "",
        hard: "The parish treasurer checks on it every evening and has noticed the smell.",
        "very-hard":
          "Whoever did it has come back: a man was seen trying the door after dark on two nights.",
      },
    },
    success:
      "The chapel was clean by Saturday. The parish noticed only the bleach and the new candles.",
    fail: "We ran out of time. The parish found it on Sunday, and the diocese is calling it vandalism.",
    backfire:
      "The congregation found it on Sunday morning, and a photograph of the altar is circulating throughout the parish.",
  },
  {
    id: "furnace",
    title: "Morgue transfer, {city}",
    cost: [30_000, 60_000],
    days: [1, 3],
    agents: 1,
    gain: [1.5, 3],
    judged: {
      text: "A body in the {city} morgue, brought in from a road accident and taken for dead, is one of them in torpor. It is booked for autopsy on Monday. A crematorium will take it on Sunday night without questions, if one of our people delivers it.",
      variants: [
        {
          weights: { faith: 1 },
          hint: "The pathologist's notes record no rigor, no lividity and liquid blood sixty hours after death. An attendant says it moved in the drawer, and the driver will take it across town only if one of ours rides in the back with it.",
          why: "It woke in transit, and our operative let go of the lid. It needed someone who would keep a hand on it the whole way.",
          success:
            "Our operative rode across the city with a hand on the lid, reciting the psalms. It knocked twice. It was cremated without further incident.",
        },
        {
          weights: { tradecraft: 0.8, insight: 0.2 },
          hint: "A camera covers the loading bay, and a guard signs out everything that leaves.",
          why: "It needed the body signed out without anyone remembering who signed.",
        },
        {
          weights: { insight: 1 },
          hint: "The crematorium operator says he has done this before for others, and his price has doubled since our first call.",
          why: "He had never done it before and backed out on the night. We should have seen he was lying.",
        },
      ],
      tiers: {
        easy: "It is the night shift, and the attendant has not asked a question in twenty years.",
        routine: "",
        hard: "The pathologist has already taken samples and wants to examine it again.",
        "very-hard":
          "The family has asked to view it first, and the injuries from the accident have closed.",
      },
    },
    success:
      "The body was cremated before Monday. The paperwork records the family's wish for a quick cremation.",
    fail: "We could not move it in time. The autopsy found nothing it could name, and the report says so.",
    backfire:
      "It woke before Monday. The morning shift found the drawer open and the bay door broken, and the police want to know who signed for it.",
  },
  // Muscle: hard men in the way, and someone who only respects strength.
  {
    id: "lock-up",
    title: "The lock-up, {city}",
    cost: [25_000, 55_000],
    days: [1, 3],
    agents: 2,
    gain: [1.5, 3],
    judged: {
      text: "A crew in {city} has been running vans for a thrall: cleaned out, re-plated and sold on. One of the drivers talked in a bar, and police will raid their lock-up on Friday. The contents of the last van must be gone before then.",
      variants: [
        {
          weights: { combat: 1 },
          hint: "Four of them sleep there in shifts with a dog, under orders that nothing leaves. They will enforce it.",
          why: "They enforced it. It needed people who could get past four men and a dog and leave with the van.",
          success:
            "There was a brief confrontation in the yard, which the crew lost. The van went into the river with its plates removed.",
        },
        {
          weights: { combat: 0.7, insight: 0.3 },
          hint: "The driver who talked has gone back to the crew to make amends, and he holds the keys. He is afraid of them, and should be more afraid of us.",
          why: "He remained more afraid of them than of us. It needed someone who could change his mind in one conversation.",
          success: "The driver handed over the keys at 0400 and has left the city.",
        },
        {
          weights: { tradecraft: 1 },
          hint: "Police have already put a camera on the gate, and an unmarked car parks at the end of the road at night.",
          why: "It needed the van moved past the camera and the car without either noticing. Both noticed.",
        },
      ],
      tiers: {
        easy: "The crew are drunk most nights, and the dog is old.",
        routine: "",
        hard: "They have been robbed before and keep a shotgun under the workbench.",
        "very-hard": "The thrall they work for is at the lock-up in person, waiting with them.",
      },
    },
    success:
      "When police opened the lock-up on Friday, it held three stolen cars and nothing else.",
    fail: "We did not get the van out. Police found it, and a forensic team is examining it.",
    backfire:
      "It went wrong in the yard, loudly. The raid found the lock-up, the van, and a fresh bloodstain that is not the crew's.",
  },
  {
    id: "hunters",
    title: "Vigilantes, {city}",
    cost: [15_000, 40_000],
    days: [1, 3],
    agents: 1,
    gain: [1.5, 3],
    judged: {
      text: "A group of men in {city} has identified what is living in a block of flats on their estate. On Saturday night they intend to go in with petrol and crowbars and stream it live. They will be killed, the block will burn with the residents inside, and it will be watched nationally.",
      variants: [
        {
          weights: { combat: 1 },
          hint: "Most are ex-army and drink together. They will not listen to anyone they think they could beat.",
          why: "They tested our operative, who lost. It needed someone they could not beat.",
          success:
            "Their leader threw the first punch in the car park behind the pub and lost. They then listened. They have stood down and given us the address.",
        },
        {
          weights: { combat: 0.6, faith: 0.4 },
          hint: "Their leader lost a daughter in that block in the spring. He does not want to be talked out of it; he wants someone who will go in with him and do it properly.",
          why: "He wanted someone who could stand in that building beside him, and did not believe ours could.",
          success: "He has agreed to leave it to us, on condition that he waits outside. He will.",
        },
        {
          weights: { insight: 1 },
          hint: "The one with the phone talks about followers, and about the documentary he plans to make afterwards.",
          why: "The cameraman was the risk, and he wanted attention. We should have offered him something better to film.",
          success:
            "The cameraman has been promised an exclusive on a story that will not come. Without the stream, the others lost their resolve.",
        },
      ],
      tiers: {
        easy: "Half of them are already reconsidering.",
        routine: "",
        hard: "They have bought a shotgun and recruited a man from the pub who claims to have done this before.",
        "very-hard": "They have brought it forward to tonight, and the stream has been advertised.",
      },
    },
    success: "Saturday night passed without incident. The block is left for us to deal with.",
    fail: "They went in anyway and came out with an account no one believed. The block is empty; whatever was there has moved.",
    backfire:
      "They went in, live. The stream cut out after four minutes, and those four minutes are widely circulating.",
  },
  {
    id: "commissioner",
    title: "The bishop's request, {region}",
    text: "A diocesan bishop in {region} is a close associate of the police commissioner. In return for a donation to his restoration fund, he can ask that investigations touching on us be consolidated and shelved.",
    cost: [75_000, 130_000],
    days: [4, 6],
    agents: 0,
    gain: [1.5, 3],
    success: "Three open files have been consolidated into one, which has been shelved.",
    fail: "The commissioner was courteous and took no action.",
    backfire:
      "The commissioner mentioned the bishop's request to his deputy, who has no loyalty to the Church.",
  },
];

export const templateById = (id: string) => TEMPLATES.find((t) => t.id === id);
