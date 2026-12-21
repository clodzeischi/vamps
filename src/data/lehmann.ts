// Dr. Lehmann's word when a topic is done (docs/design/research.md, "Dr. Lehmann's own messages"):
// personal, upbeat, a little odd, and set on bringing every operator home. The report says the
// science; she says what it means to her. Shown only while she is on the staff.

const LINES: Record<string, string> = {
  "archives-1":
    "Eight hundred years, and the answer was in a box in the Vatican all along. The inquisitors took samples! Badly, with no gloves, but they took them. Matteo can build us something better.",
  "archives-2":
    "Six houses on four continents. I had to sit down for that one. We need to be able to reach them, and our jets can't yet.",
  palaeography:
    "My historians can read Ming clerical script now, and they won't stop telling me about it. I'm very proud of them. We know where every house came from, and how the old Inquisition held a live one.",
  "vampire-physiology":
    "They're not magic. I can't tell you how relieved I am to say that. They're biology, and biology has weak points. Silver is the first one: please make sure everyone has some.",
  "vampire-physiology-2":
    "Fire and light, and a sleep they can't help. I keep a little list of things that hurt them on my wall now. It's getting longer, which I find very cheering.",
  "sensory-physiology":
    "They see and hear far better than we do, which also means a flashbang hits them at least as hard as it hits us. Some houses, a good deal harder. There's a certain justice in that.",
  biocontainment:
    "The suite protocols are written and my people are trained. Nobody in this lab gets bitten by a test tube on my watch. Build the suite and we can finally open the virus up.",
  provirus:
    "Five elders' blood in one freezer. Do you know what your teams went through for that? I do; I read every after-action report. We have the virus whole. Now we can go after what every house shares.",
  "perfecti-strain":
    "We have her. Not literally, not yet, but her strain is on my screen and it has a switch the others don't. I've designed something that turns it off. Bring it to her, and then bring everyone home.",
  "spiritual-exercises":
    "I was sceptical. Ten days of examen, and my own sleep is better. The operators' too. I'll take it.",
  "thrall-dependence":
    "Poor things. They're addicts, and someone made them that way. If we time the offer right, some of them will come over to us, and I'd much rather that than the other ending.",
  "pastoral-theology":
    "Our people carry a lot home with them, and so do the thralls we let go. A chapel and a good priest is the cheapest medicine I've ever prescribed.",
  discernment:
    "We can't stop them reaching into someone's head yet. We can teach our people to notice and climb back out faster. Half a turn is half a turn.",
  pheromones:
    "It was a smell all along. A smell! A nasal spray before every raid, please. Treat it like seatbelts.",
  "haemolytic-chemistry":
    "No more kneeling beside a body under fire to finish it. The agent goes in with the round now. And the crossbow is quiet, which I'm told is a selling point.",
  metalloporphyrins:
    "A coated blade, and the one it drops doesn't get up again. It means getting very close, so please only send people who are good at that.",
  "torpor-metabolism":
    "Inject at the trunk, not the arm. Five seconds saved doesn't sound like much until you're the one standing there in a dark room.",
  "vampire-sedation":
    "We can bring one home alive. I'd love a live one, honestly. I'd love it more if nobody got hurt bringing it to me.",
  "tissue-regeneration":
    "Their own repair, in a syringe, for our wounded. It costs us tissue every time, so it's for the bad ones. I've never been so happy to see a wound close.",
  pyrotechnics:
    "Fire, in every calibre we carry. It works, but it isn't subtle, so please be careful indoors.",
  "pulsed-xenon":
    "My team named it the Sparkle and I didn't have the heart to stop them. Throw it through the door first, and nothing in there gets back up.",
  excimer:
    "A laser that crosses a street without a sound. It's heavy and it eats capacitors, but I've never built anything I'm prouder of.",
  "uv-weaponry":
    "The Kin taught us exactly which light hurts the rest of them. Nothing to carry yet, but now I know what to build, and it won't be a lamp.",
  "image-intensification":
    "Goggles that look like ski gear and see like an owl. And the Jade Court can't hide from them. Hide and seek is over.",
  doppler:
    "Now we know who's behind the door before we open it. That's the whole point of science, really.",
  "tracking-tags":
    "Every thrall we let go can show us the way home now. Strictly speaking it's a bit rude, but they started it.",
  "feral-neuropathology":
    "Starvation eats the brain from the front. Grim. But now we can see how hungry each house is, and a hungry house is sloppy.",
  "haem-chelation":
    "One bolt, and the vampire forgets which side it's on for a while. Please fire it at a crowd of them, not near ours.",
  "forensic-epidemiology":
    "Their feedings show up in the death statistics, the way an outbreak would. Sad work for my analysts, but it finds them while they're still feeding.",
  "combat-stims":
    "One injection, and your operator keeps up with a feral for a few minutes. Just a few. I wish it were more.",
  "field-medicine":
    "The third-day fever was never an infection. We were treating it all wrong, and it's fixed now. Everyone should heal faster. This is the kind of result I live for.",
  "combat-surgery":
    "Most of the people we've lost could have been saved with the right kit. That one hurts to write. The kits are ready to build, so please build them.",
  "trauma-3":
    "An operating theatre in a business jet. The wounded don't have to wait for a hospital anymore. I want one on every jet that flies twice in a row.",
  haematology:
    "Something in a victim's blood makes our people harder to kill. I've made it into a course for everyone. It feels strange to get something good out of all that harm, but we'll take it.",
  "composite-armour":
    "Two kilos, fits under a jacket, stops a claw. It's a start. I want better, and I'm going to get it.",
  stf: "Liquid armour that goes stiff when something hits it. It still hides under a coat. I may have hugged the test dummy.",
  "boron-carbide":
    "The best armour we can make. It's heavy and it screams 'soldier', but please wear it whenever you can get away with it.",
  "signal-analysis":
    "They choose what they say, but not when they say it. Our stations have been throwing that away for thirty years. Let's stop.",
  "advanced-signals":
    "A network has a hole where its boss is. Every lead can point to the next one now.",
  "pattern-analysis":
    "They keep a twenty-four hours and forty minutes day. Nobody human does. The false leads should thin out nicely.",
  cryptanalysis:
    "Their thralls reuse their keys. Everyone does, frankly. We can't read every message, but we can see who talks to whom.",
  psychophysiology:
    "The polygraph is retired, and I won't miss it. We should catch their doubles earlier now. Fewer surprises at the door.",
  "trace-evidence":
    "Our cover-up teams now know what a police lab looks for. Less of us left behind at a scene.",
  "stable-isotopes":
    "Our analysts can watch their sources for months without leaving fingerprints. Very boring to explain, very important.",
  "genetic-obfuscation":
    "Tissue we sell now reads as an ordinary cell line. It's a mask, not a disguise, so don't get greedy.",
  "humint-training":
    "Eight centuries of tradecraft, written up as a course. The case officers have their academy.",
  "narrative-control":
    "Ashgrove never denies anything. They drown the story in other stories. I find that horribly clever, and now it's ours.",
  "advanced-ballistics":
    "The Sahel fighters stiffen under a hit faster than a rifle round can cut. A .338 doesn't give them the time. Stay far away from them, please.",
  genealogy: "A sample can name a cousin now. Families remember things. Be gentle with them.",
  "fournier-register":
    "The families who hid the Perfect in 1244 are still on the same farms. Some of them will talk. Some of them will tell her we asked, so be careful.",
  "lab-automation":
    "Robots for the pipetting. My people can do actual thinking now. Matteo has the refit plans.",
  "workshop-tooling":
    "Matteo has been drawing machines on napkins for a year. Now he gets real ones. Everything will come off the line faster.",
};

/** Her word on each house's Analysis. */
const ANALYSIS: Record<string, string> = {
  ashgrove:
    "Ashgrove on paper at last. Read the Bloodlines file before anyone goes near them, please. Silencer bolts are ready to build.",
  huaca:
    "The Huaca Line's weaknesses are confirmed, and how they take silver is in the file. Brief the teams before they go. Silencer bolts are ready to build.",
  carcassonne:
    "Her own house, on my bench. She will know we have it, and I'm nervous about what comes next. Keep the runway ready.",
  sahel:
    "The Sahel Brood's weaknesses are confirmed. No more guessing in the desert. Silencer bolts are ready to build.",
  jade: "We know the Jade Court now, even if we still can't see them. Silencer bolts are ready to build.",
  nullarbor:
    "The Nullarbor Kin, confirmed. They walk in daylight, so don't count on the sun out there. Silencer bolts are ready to build.",
};

/** What she says on finishing this topic, if anything. */
export function lehmannOn(id: string): string | undefined {
  return id.startsWith("analysis-") ? ANALYSIS[id.slice(9)] : LINES[id];
}
