// Specialists the section finds (docs/design/intelligence.md, "The section"): tasked with
// "a scientist strong in Biology", the analysts go through records and publications (OSINT) and
// put forward two people, each strong in what was asked. They join the month's candidates on the
// Hiring tab and stay there a while, past the monthly turnover, before they take other work.
import {
  APTITUDE_CAP,
  APTITUDES,
  aptitudeIds,
  type Aptitude,
  type Role,
} from "../../data/aptitudes";
import { STAFF } from "../../data/installations";
import { rng } from "../core/rng";
import { post, type Candidate, type GameState } from "../core/state";
import { DAY } from "../core/time";
import { generateCandidate } from "./personnel";

/** Candidates one specialist search puts forward. */
export const TALENT_LEADS = 2;
/** Section points for each: an operator, whose strength tells in battle, takes twice as long. */
export const talentPoints = (role: Role) => (role === "operator" ? 18 : 9);
/** Days a found specialist waits for us before taking other work. */
export const TALENT_STAY_DAYS = 60;
/** The aptitude asked for rolls in this range, lifted by the section's OSINT above the middle. */
export const TALENT_ROLL: [number, number] = [65, 75];
/** Points added per point of the section's OSINT over 50, up to TALENT_LIFT_MAX. */
const TALENT_LIFT = 0.2;
const TALENT_LIFT_MAX = 10;

/** A role's name for the section's words: "an operative", "a scientist". */
export const roleName = (role: Role) => (role === "operator" ? "Operative" : STAFF[role].name);

export const aptitudeName = (role: Role, id: Aptitude) =>
  APTITUDES[role].find((a) => a.id === id)?.name ?? id;

export const isTalentAptitude = (role: Role, id: unknown): id is Aptitude =>
  aptitudeIds(role).includes(id as Aptitude);

/** Who they were before: two backgrounds for each aptitude, in their file's words. */
const BACKGROUNDS: Record<Aptitude, [string, string]> = {
  combat: [
    "Twelve years in special forces, the last four as a team sergeant. Left after an inquiry into a night raid that cleared the team and ended careers anyway.",
    "A police tactical unit's point man for a decade. Resigned when the unit was cut; has been teaching close-quarters shooting to private clients since.",
  ],
  tradecraft: [
    "A former officer of a national intelligence service, posted twice abroad. Resigned after an operation was compromised; never blamed in writing.",
    "Ran surveillance teams for a customs investigation service for eight years. Known for never having been made on the street.",
  ],
  insight: [
    "A police interrogator with a record of confessions that held in court. Left after a case that did not, through no fault of theirs.",
    "A forensic psychologist who assessed violent offenders for the courts. Wrote a paper on predatory manipulation that nobody wanted to publish.",
  ],
  faith: [
    "A priest who served as a hospital chaplain in the worst wards for nine years. Their bishop calls them unshakeable, and means it as a warning.",
    "Raised in an enclosed order and left before final vows, by choice. Keeps the hours still. Fasted forty days once, and walked out of it steady.",
  ],
  biology: [
    "A virologist, ten years at a university hospital's research institute. Left after a dispute over a paper on an unusual blood pathogen that was never published.",
    "A haematologist who ran a transfusion service's reference laboratory. Flagged a series of samples nobody could explain, and was moved on for it.",
  ],
  psychology: [
    "A clinical psychologist who studied coercive control in cults. Their last study lost its funding when the group in it sued.",
    "A neuropsychologist on compulsion and dependency, published widely. Turned down a pharmaceutical post on principle.",
  ],
  physics: [
    "An optical physicist from a defence laboratory, cleared to a high level until the programme closed. Knows light and sensors better than anyone we have.",
    "A materials scientist who worked on ceramic armour for a manufacturer. Left when the firm sold the line abroad.",
  ],
  humanities: [
    "A historian of the medieval Church with the archives' trust. Reads Latin, Occitan and Old French; has handled sealed material before.",
    "A palaeographer and archivist, twenty years in diocesan and state archives. Dates a hand to its decade at a glance.",
  ],
  ballistics: [
    "An armourer from a national army's test range, then a gunsmith of some reputation. Has built rifles for competition shooters at a world level.",
    "Developed loads for an ammunition maker's law-enforcement line. Left over a recall the firm handled badly.",
  ],
  avionics: [
    "Twenty years maintaining business jets for a charter operator; signs off avionics on aircraft that carry heads of state.",
    "An air force avionics technician, then a flight-test engineer for a manufacturer. Grounded by a medical, not by any lack of skill.",
  ],
  electronics: [
    "A signals engineer from a telecoms operator's lawful-intercept team. Knows what a network keeps, and how to keep out of it.",
    "Designed sensors for a drone maker until it was bought out. Builds and repairs anything with a circuit in it, and asks no questions.",
  ],
  chemistry: [
    "A forensic chemist from a national police laboratory. Left after testifying in a case the prosecution would rather had gone away.",
    "A pharmaceutical process chemist, fifteen years scaling up compounds. Knows what can be made in a small room and what can't.",
  ],
  osint: [
    "A financial investigator who traced shell companies for a journalists' consortium. Finds the person behind any company in an afternoon.",
    "Twelve years in a government open-source centre, reading what the world publishes in five languages.",
  ],
  humint: [
    "A former case officer, three postings, two of them hard ones. Ran agents nobody else could hold on to.",
    "A missionary for years in places without consulates. Knows how to be trusted quickly, and when not to trust.",
  ],
  sigint: [
    "A signals analyst from a national listening service, at the desk that matches voices to numbers. Retired early on a pension and a grievance.",
    "Built traffic-analysis tools for a mobile operator's fraud team. Can tell who knows whom from who calls whom, and when.",
  ],
  ci: [
    "A counter-intelligence investigator who caught a mole that two services missed. The thanks was a quiet transfer.",
    "An internal-affairs officer for a big police force. Nobody liked them; nobody they cleared ever turned out to be dirty.",
  ],
};

/** A specialist the section found: strong in `aptitude`, the rest as anyone's. */
export function findSpecialist(
  s: GameState,
  role: Role,
  aptitude: Aptitude,
  osint: number,
): Candidate {
  const r = rng(s);
  const c = generateCandidate(s, role);
  const lift = Math.min(TALENT_LIFT_MAX, Math.max(0, (osint - 50) * TALENT_LIFT));
  c.aptitudes[aptitude] = Math.min(
    APTITUDE_CAP,
    Math.max(c.aptitudes[aptitude] ?? 0, r.int(...TALENT_ROLL) + Math.round(lift)),
  );
  const background = r.pick(BACKGROUNDS[aptitude]);
  c.spotted = { aptitude, background, until: s.time + TALENT_STAY_DAYS * DAY };
  s.candidates.push(c);
  post(s, {
    kind: "info",
    title: `${roleName(role)} found: ${c.name}`,
    body: `The section has a file on ${c.name}, strong in ${aptitudeName(role, aptitude)} (${Math.round(c.aptitudes[aptitude]!)}).\n\n${background}\n\nApproached, and willing to talk. They will wait ${TALENT_STAY_DAYS} days for us: hire them at any base, in Personnel, Hiring.`,
  });
  return c;
}

/** Found specialists past their wait take other work. */
export function dropLapsedSpecialists(s: GameState) {
  s.candidates = s.candidates.filter((c) => !c.spotted || c.spotted.until > s.time);
}
