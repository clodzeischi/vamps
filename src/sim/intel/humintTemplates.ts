// What an asset can be asked to do (docs/design/covert.md): the calls and disinformation offered, each with the hints that tell the player who to send.
import { type JudgedTemplate } from "./judged";
import { type CovertEffect } from "../core/state";
import { type AssetKind } from "./humint";

export interface HumintTemplate {
  id: string;
  kind: "call" | "disinfo";
  effect: CovertEffect;
  title: string;
  cost: [number, number];
  days: [number, number];
  judged: JudgedTemplate;
  /** Only through these kinds of asset (default: any). */
  through?: AssetKind[];
  success: string;
  /** A failure on an easy or routine job: the asset stays, shaken. */
  shaken: string;
  /** A failure on a hard job: the asset is burned. */
  fail: string;
  catastrophe: string;
}

// {name} the asset, {role} who they are, {city}, {region}, {bloodline} the target.
// Hints follow the vocabulary in sim/campaign/coverups.ts.
export const HUMINT_TEMPLATES: HumintTemplate[] = [
  {
    id: "call-money",
    kind: "call",
    effect: "steady",
    cost: [10_000, 30_000],
    days: [1, 2],
    title: "{name} requests a higher fee",
    judged: {
      text: "{name}, our {role} in {city}, says the risk has increased and the fee should too.",
      variants: [
        {
          weights: { insight: 1 },
          hint: "They mentioned a new car twice and the risk not at all.",
          laity: true,
          why: "It was never about the risk. A better read of them would have shown it.",
        },
        {
          weights: { faith: 0.7, insight: 0.3 },
          hint: "They have started going to Mass again, and asking whether the work they do for us is a sin.",
          laity: true,
          why: "They needed to hear that it was not. We discussed money.",
          success: "An hour in a side chapel and no payment. {name} continues at the existing fee.",
        },
        {
          weights: { combat: 0.7, insight: 0.3 },
          hint: "Someone has been pressuring them for a cut, and they want it stopped.",
          why: "The man pressuring them is still doing it. It needed someone he would have backed down from.",
          success:
            "The man demanding a cut has withdrawn the demand. {name} continues at the existing fee.",
        },
      ],
      tiers: {
        easy: "They would settle for being taken seriously.",
        routine: "",
        hard: "They claim to have another buyer.",
        "very-hard": "They have already met the other side once.",
      },
    },
    success: "A long lunch and a one-off payment. {name} continues at the existing fee.",
    shaken:
      "{name} took the payment and complained. They remain with us, for now, and are unhappy.",
    fail: "{name} took the payment and has stopped answering. We assess them as lost.",
    catastrophe:
      "{name} went to the police with everything, including the names of every other agent we run in {region}.",
  },
  {
    id: "call-followed",
    kind: "call",
    effect: "lead",
    cost: [5_000, 20_000],
    days: [1, 3],
    title: "{name} reports surveillance",
    judged: {
      text: "{name} has seen the same car outside their home in {city} three nights running.",
      variants: [
        {
          weights: { tradecraft: 1 },
          hint: "It parks in a different spot each night, always with a view of the door.",
          why: "We were seen watching. It needed someone who can work a street unnoticed.",
        },
        {
          weights: { insight: 0.8, faith: 0.2 },
          hint: "{name} is calling every hour, wants protection, and has been drinking.",
          why: "They needed calming, not protecting, and we missed it.",
          success:
            "There was a car, once; the rest was nerves, and {name} is steadier. Talking it through, they recalled where the car went.",
        },
        {
          weights: { combat: 0.7, tradecraft: 0.3 },
          hint: "Last night the driver got out and tried their door.",
          why: "The driver was waiting for us and had the upper hand.",
        },
      ],
      tiers: {
        easy: "The watcher smokes with the window down and is making little effort.",
        routine: "",
        hard: "Whoever it is has done this before.",
        "very-hard": "There are now two cars, changing shifts like a professional team.",
      },
    },
    success:
      "{name} was right. The watcher was a thrall, and we followed him back to his own people.",
    shaken: "We did not identify the watcher, but he has not returned. {name} remains nervous.",
    fail: "Our operator was spotted. {name} is compromised and has gone to ground.",
    catastrophe:
      "The watcher identified our operator, followed them in turn, and rolled up our network in {region}.",
  },
  {
    id: "call-cousin",
    kind: "call",
    effect: "intel",
    cost: [10_000, 25_000],
    days: [2, 3],
    title: "{name} proposes a new contact",
    judged: {
      text: "{name} has a cousin who works nights at a freight depot in {city} and has seen something. {name} wants us to meet him. He has not been vetted.",
      variants: [
        {
          weights: { insight: 1 },
          hint: "He is too eager, and has asked {name} how much the Church pays.",
          why: "He was selling, and we bought without checking.",
        },
        {
          weights: { faith: 0.7, insight: 0.3 },
          hint: "He has not slept properly since he saw what was in the containers, and crosses himself when he talks about it.",
          why: "He needed someone who could hear his account without reacting.",
        },
        {
          weights: { tradecraft: 0.7, insight: 0.3 },
          hint: "The depot has extensive camera coverage, and his shift supervisor watches him.",
          why: "The meeting was observed. It needed someone who could arrange it unseen.",
        },
      ],
      tiers: {
        easy: "He is eager to tell someone.",
        routine: "",
        hard: "He has already told two people, neither of them ours.",
        "very-hard": "The depot is under the house's control, from the gate to the loading bays.",
      },
    },
    success: "The cousin is genuine, frightened, and gave useful detail.",
    shaken:
      "The cousin has withdrawn and will not meet again. {name} is embarrassed but remains with us.",
    fail: "The cousin talked about the meeting to the wrong people. {name} is compromised with him.",
    catastrophe:
      "The cousin was working for the house. He knew {name}, and {name} knew our other agents in {region}.",
  },
  {
    id: "call-tonight",
    kind: "call",
    effect: "lead",
    cost: [5_000, 15_000],
    days: [1, 1],
    title: "{name} requests an urgent meeting",
    judged: {
      text: "Coded call from {name} in {city}: something has happened that cannot be discussed by phone.",
      variants: [
        {
          weights: { tradecraft: 1 },
          hint: "They want to meet at the station at midnight, on a regular police patrol route.",
          why: "The meeting needed someone who could get there and away unseen.",
        },
        {
          weights: { combat: 0.8, faith: 0.2 },
          hint: "Shouting could be heard in the background before the line dropped.",
          why: "Whoever was shouting was still there when we arrived, and we were not prepared for them.",
        },
        {
          weights: { faith: 0.8, insight: 0.2 },
          hint: "They were whispering, and kept repeating that they had seen its face.",
          why: "They had seen one of them and needed someone who could hear the description and stay steady.",
        },
      ],
      tiers: {
        easy: "They sounded more excited than afraid.",
        routine: "",
        hard: "They named a meeting place they have never used before.",
        "very-hard": "They said they could not be sure the line was clean, and hung up.",
      },
    },
    success: "Something had happened, and we now have a location.",
    shaken: "The meeting went badly, and {name} gave nothing coherent. They remain with us.",
    fail: "Our operator arrived late, and {name} was gone. We do not know whether they ran or were taken.",
    catastrophe:
      "It was a trap, and {name} had walked into it first. By morning the house had the names of our other agents in {region}.",
  },
  {
    id: "call-sell",
    kind: "call",
    effect: "intel",
    cost: [40_000, 80_000],
    days: [2, 4],
    through: ["facilitator", "pr", "informant"],
    title: "{name} offers a document",
    judged: {
      text: "{name} has copied a file in {city} and claims it is worth a great deal.",
      variants: [
        {
          weights: { insight: 1 },
          hint: "They will not show it before payment, and the price keeps changing.",
          why: "The file was never what they claimed. A sharper read would have caught it before payment.",
        },
        {
          weights: { tradecraft: 0.7, insight: 0.3 },
          hint: "They copied it in a hurry, from an office with cameras.",
          why: "The copying left a trail, and our handling of it led back to us.",
        },
      ],
      tiers: {
        easy: "They are nervous and want it off their hands.",
        routine: "",
        hard: "Someone else has been asking about the same file.",
        "very-hard": "The file came from the house's own lawyers, who account for every document.",
      },
    },
    success: "The file is genuine and worth the price.",
    shaken: "The file was worthless, and we declined it. {name} is resentful but remains with us.",
    fail: "The file was fabricated, and someone knew {name} had obtained it. {name} is finished.",
    catastrophe:
      "The file was bait. Our inquiries about it compromised {name} and everyone connected to them in {region}.",
  },
  {
    id: "call-enough",
    kind: "call",
    effect: "cheaper",
    cost: [5_000, 15_000],
    days: [1, 2],
    title: "{name} wants to stop",
    judged: {
      text: "{name} wants to end the relationship.",
      variants: [
        {
          weights: { faith: 1 },
          hint: "They have been to confession for the first time in years and have been preoccupied since.",
          laity: true,
          why: "They needed to be convinced the work is right. We could not convince them.",
        },
        {
          weights: { insight: 0.8, tradecraft: 0.2 },
          hint: "They cite their family. They have also been seen twice with an unidentified man.",
          why: "It was not the family, and we missed it.",
        },
        {
          weights: { combat: 0.6, faith: 0.4 },
          hint: "A stranger approached their daughter at the school gates and used their name.",
          laity: true,
          why: "They needed to believe someone would protect them. We did not convince them.",
        },
      ],
      tiers: {
        easy: "They want to be talked round.",
        routine: "",
        hard: "They have already packed.",
        "very-hard": "They have already told their family everything.",
      },
    },
    success:
      "{name} will continue, and has accepted a reduced fee: they want this finished as much as we do.",
    shaken: "{name} will continue for now, but no longer returns calls the same day.",
    fail: "{name} could not be persuaded and has left.",
    catastrophe:
      "{name} told their family everything, and the family went to the press. Our network in {region} is finished.",
  },
  {
    id: "dis-trail",
    kind: "disinfo",
    effect: "false-trail",
    cost: [80_000, 150_000],
    days: [4, 7],
    through: ["informant", "facilitator"],
    title: "Deception: {bloodline}, {region}",
    judged: {
      text: "Through {name}, our {role} in {city}, we can pass {bloodline} a false report that we are closing in from the wrong direction. If they act on it, they will suspend operations and reposition their defences, and we will know how.",
      variants: [
        {
          weights: { insight: 1 },
          hint: "The report has to reach one of their intermediaries, a lawyer who accepts nothing he cannot verify.",
          why: "The lawyer did not accept it. We misjudged what he would believe.",
        },
        {
          weights: { tradecraft: 1 },
          hint: "It has to be planted: documents left where their people search, and calls on a line we know they monitor.",
          why: "The plant was clumsy, and they identified who placed it.",
        },
      ],
      tiers: {
        routine: "",
        hard: "They have been deceived once before and are alert to it.",
        "very-hard": "Their elder verifies every report personally.",
      },
    },
    success:
      "{bloodline} acted on it. Their operations in {region} have stopped while they reposition, and their sites there are now oriented against the wrong approach.",
    shaken:
      "{bloodline} did not act on it and does not appear to know who tried. {name} remains with us.",
    fail: "{bloodline} detected the deception and traced it to {name}. {name} is compromised.",
    catastrophe:
      "{bloodline} traced the deception through {name} to every agent we run in {region}.",
  },
  {
    id: "dis-counter",
    kind: "disinfo",
    effect: "counter-story",
    cost: [60_000, 120_000],
    days: [3, 5],
    through: ["pr"],
    title: "Counter-narrative, {region}",
    judged: {
      text: "The houses' media campaign in {region} has taken hold. {name}, our {role} in {city}, can place the counter-story: the money behind the campaign and whose interests it serves.",
      variants: [
        {
          weights: { insight: 1 },
          hint: "It needs an editor willing to run it, and he will have to be persuaded it is true.",
          why: "The editor did not believe us. A better read of him would have shown what he needed to see.",
        },
        {
          weights: { faith: 0.7, insight: 0.3 },
          hint: "The campaign targeted the Church directly, and the parishes of {region} want a response from someone who believes it.",
          why: "The response needed conviction behind it, and ours did not carry.",
        },
      ],
      tiers: {
        easy: "The campaign is already losing credibility on its own.",
        routine: "",
        hard: "The campaign's backers are local and well regarded.",
        "very-hard": "Half the press in {region} has taken their money.",
      },
    },
    success: "The counter-story was widely picked up. Opinion in {region} has shifted back.",
    shaken: "No outlet ran it, and none recalls who asked. {name} remains with us.",
    fail: "No outlet ran it, and the people approached remember who asked. {name} is compromised.",
    catastrophe:
      "It ran, with {name}'s name attached, and the names of every other agent we have in {region}.",
  },
  {
    id: "dis-bait",
    kind: "disinfo",
    effect: "bait",
    cost: [100_000, 180_000],
    days: [5, 8],
    title: "Bait: {bloodline}, {city}",
    judged: {
      text: "{name} can let it be known, to the right people in {city}, that the Order holds something {bloodline} wants back. Whoever is sent to recover it can be followed home.",
      variants: [
        {
          weights: { tradecraft: 1 },
          hint: "Whoever comes will be careful, and the streets around the drop are narrow and quiet.",
          why: "They detected the surveillance. It needed someone who can follow without being seen.",
        },
        {
          weights: { combat: 0.7, tradecraft: 0.3 },
          hint: "Whoever comes will come in numbers and will not leave without it.",
          why: "They came in numbers, and we could not hold them long enough to follow.",
        },
      ],
      tiers: {
        routine: "",
        hard: "They will send someone experienced.",
        "very-hard": "They will send one of the vampires, not a thrall.",
      },
    },
    success:
      "They came for it, and we followed them home. Our picture of {bloodline} has improved.",
    shaken:
      "No one took the bait, and no one appears to have noticed who set it. {name} remains with us.",
    fail: "No one took the bait, but someone noticed who set it. {name} is compromised.",
    catastrophe:
      "They took the bait, and {name} with it, and through {name} every agent we have in {region}.",
  },
];

export const isHumintTemplate = (id: string) => HUMINT_TEMPLATES.some((t) => t.id === id);
export const humintTemplate = (id: string) => HUMINT_TEMPLATES.find((t) => t.id === id);
