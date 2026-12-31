import type { MojiName } from "@/components/tallymoji";

// The "why it matters" card under the ring on Home: one research finding at a time, matched to how much this person has had today.
// A new one comes up on about three drinks in four (stepFor), and it's always one they haven't seen lately (whyStat).
//
// Rules for anything added here:
// - Every number comes from the linked paper's abstract. Say "linked to" for observational studies, never "prevents".
// - `caveat` states the study's biggest weakness, including studies that disagree.
// - `atOz` is the amount the study tested, in plain water. A finding above someone's own goal is never shown, so
//   nothing here can push anyone to drink past it (0078).
// - No weight-loss claims: the app has teen users. Same reason there's nothing on depression.
// - Sleep: lab studies found no effect of mild dehydration on sleep (PMID 29411452, 40330587). Don't claim one.
// - Keep `stat` to 10 characters: it has to fit the card.

export type Benefit = {
  /** Stored on the device as "already seen", so don't rename one. */
  key: string;
  moji: MojiName;
  stat: string;
  title: string;
  /** The finding, in one or two plain sentences. */
  body: string;
  caveat: string;
  sources: { label: string; href: string }[];
  /** Ties it to the person, after a line on where today stands. Must hold at any intake. */
  tie?: string;
  /** Plain water a day, in oz, where the finding starts to apply, and stops if it does. */
  atOz?: number;
  maxOz?: number;
  /** first: made for the first glass. train: exercise. habit: pays off over years, so it suits a goal day. */
  kind?: "first" | "train" | "habit";
  /** The sport it's about, matched against today's synced workout. */
  sport?: RegExp;
  /** Only makes sense at some times or for some people. */
  when?: (c: BenefitContext) => boolean;
};

/** One night's wearable data. `local_day` is the morning it ended. */
export type HealthDay = { local_day: string; sleep_hours: number | null; recovery_score: number | null; resting_hr: number | null };
export type Pattern = {
  key: "recovery" | "resting_hr" | "sleep"; after: string; other: string;
  verdict: "better" | "same" | "worse"; nights: number;
};
/** Wearable data for the bubble. null = nothing connected (or it couldn't be read). */
export type BodyData = { lastNight: HealthDay | null; patterns: Pattern[] };

export type BenefitContext = {
  /** YYYY-MM-DD in the user's time zone. */
  today: string;
  /** Plain and sparkling water today. The studies measured water, so coffee, soda and the rest don't count here. */
  waterOz: number;
  /** All drinks today, which is what the goal counts. */
  todayOz: number;
  /** How many drinks were logged today. Every few drinks the stat stays put (stepFor). */
  drinks: number;
  /** Ounces logged before 7 PM today. */
  earlyOz: number;
  goalOz: number;
  /** Goal days so far this week, today included once it's hit. */
  weekGoalDays: number;
  gender?: string | null;
  weightLbs?: number | null;
  /** Today's longest synced workout (not sauna or steam). */
  workout?: { minutes?: number; activity?: string } | null;
  /** Local hour, 0-23. */
  hour: number;
  dayOver: boolean;
  body?: BodyData | null;
};

const src = (label: string, id: number) => ({ label, href: `https://pubmed.ncbi.nlm.nih.gov/${id}/` });
const oz = (n: number) => String(Math.round(n));
const OZ_PER_LB = 15.34; // fluid ounces in a pound of water
/** Below this many hours, last night counts as short. */
const SHORT_NIGHT = 6.5;
const okWeight = (lbs?: number | null): lbs is number => !!lbs && lbs >= 60 && lbs <= 700;
/** " For you, 1.5% is about 37 oz." when we know the weight. */
const ofBody = (pct: number, lbs?: number | null) => (okWeight(lbs) ? ` For you, ${pct}% is about ${oz((lbs * pct * OZ_PER_LB) / 100)} oz.` : "");
const shortNight = (c: BenefitContext) => { const h = c.body?.lastNight?.sleep_hours; return h != null && h < SHORT_NIGHT && c.hour < 14; };

/** Every finding that fits this person. */
export function benefitsFor(c: BenefitContext): Benefit[] {
  const male = c.gender === "male", female = c.gender === "female";
  const all: (Benefit | false)[] = [
    // ---------------- The first glass
    { key: "glass", kind: "first", maxOz: 10, moji: "bolt", stat: "20 min", title: "One glass can sharpen you up",
      body: "Adults who drank 10 oz of water did better on attention and memory tests just 20 minutes later.",
      caveat: "96 adults, tested once. It shows a short-term lift, not a lasting change.", sources: [src("Appetite, 2017", 27825957)] },
    { key: "reaction", kind: "first", maxOz: 0, when: (x) => x.hour < 12, moji: "sunrise", stat: "17 oz", title: "Wake up your reactions",
      body: "After a night without drinking, thirsty people reacted faster on the morning they had 17 oz of water than on the morning they had none.",
      caveat: "34 people, and practice helped too. People who weren't thirsty saw no difference.", sources: [src("Front Hum Neurosci, 2013", 23874283)] },
    { key: "fast", kind: "first", maxOz: 34, moji: "rocket", stat: "5 min", title: "That's how fast water gets to work",
      body: "Water you drink shows up in your blood within 5 minutes. A 10 oz glass is fully absorbed in about 75 to 120 minutes.",
      caveat: "Measured in 36 people with specially labeled water.", sources: [src("Eur J Appl Physiol, 2012", 21997675)] },
    { key: "sip", kind: "first", atOz: 0.9, maxOz: 10, moji: "target", stat: "<1 oz", title: "Even a few sips count",
      body: "Less than an ounce of water was enough to improve people's visual attention 20 minutes later.",
      caveat: "One session with 96 adults and 60 children. Memory took a bigger drink, about 10 oz.", sources: [src("Appetite, 2017", 27825957)] },
    { key: "calm", kind: "first", atOz: 6.8, maxOz: 34, moji: "sun", stat: "7 oz", title: "A small glass can lift your mood",
      body: "After 12 hours without water, young adults who drank 7 oz felt less tired and less irritable 90 minutes later.",
      caveat: "64 young adults in one trial, split across four groups.", sources: [src("Int J Environ Res Public Health, 2020", 33114364)] },
    { key: "memory", kind: "first", atOz: 10, maxOz: 34, moji: "sparkle", stat: "10 oz", title: "Enough to help your memory",
      body: "Adults who drank 10 oz of water remembered more on a short-term memory test 20 minutes later. A sip wasn't enough.",
      caveat: "96 adults, tested once. Children aged 7 to 9 didn't get the memory boost.", sources: [src("Appetite, 2017", 27825957)] },
    { key: "judgment", atOz: 16.9, moji: "target", stat: "17 oz", title: "Better judgment calls",
      body: "After a night without food or drink, people did better on judgment and decision-making tests when they'd had 17 oz of water first.",
      caveat: "29 adults, each tested twice. It didn't depend on how thirsty they felt.", sources: [src("Psychol Res, 2020", 30666412)] },
    { key: "juggle", atOz: 16.9, moji: "sparkle", stat: "17 oz", title: "More room in your working memory",
      body: "After 12 hours without water, 17 oz improved young adults' working memory. Smaller drinks of 3 or 7 oz didn't.",
      caveat: "64 young adults in one trial, split across four groups.", sources: [src("Int J Environ Res Public Health, 2020", 33114364)] },
    { key: "stand", atOz: 16.9, moji: "up", stat: "+5 min", title: "Steadier on your feet",
      body: "On a tilt table, healthy people lasted about 5 minutes longer before feeling faint when they'd had 17 oz of water 15 minutes earlier.",
      caveat: "13 healthy adults in a lab. If you often feel faint, see a doctor.", sources: [src("Circulation, 2002", 12451007)] },

    // ---------------- Health, at the amounts that were studied
    { key: "glucose", atOz: 16.9, maxOz: 34, moji: "target", stat: "32%", title: "Lower odds of high blood sugar",
      body: "Adults who drank 17 to 34 oz of water a day had 32% lower odds of developing high blood sugar over 9 years than those who drank less.",
      caveat: "Observational, so it can't prove cause. Above 34 oz the difference was 21%, small enough to be chance.", sources: [src("Diabetes Care, 2011", 21994426)] },
    { key: "kidney", atOz: 33.8, moji: "drop", stat: "7%", title: "Lower kidney stone risk, per bottle",
      body: "Every extra 17 oz of water a day was linked to a 7% lower risk of kidney stones, across studies of 351,081 people.",
      caveat: "Observational, so it can't prove cause. Trials in people who already had a stone also found fewer repeat stones.", sources: [src("Medicine, 2015", 26166074), src("J Nephrol, 2016", 26022722)] },
    { key: "heart", kind: "habit", atOz: 40, moji: "heart", stat: male ? "54%" : female ? "41%" : "41–54%", title: "Lower risk of dying from heart disease",
      body: male ? "Men who drank 5 or more glasses of water a day (about 40 oz) had a 54% lower risk over 6 years than men who drank 2 or fewer."
        : female ? "Women who drank 5 or more glasses of water a day (about 40 oz) had a 41% lower risk over 6 years than women who drank 2 or fewer."
        : "Adults who drank 5 or more glasses of water a day (about 40 oz) had a lower risk over 6 years than those who drank 2 or fewer: 41% for women, 54% for men.",
      caveat: "Observational, in 20,297 Adventists aged 38 and up, so it can't prove cause. A Dutch study found no link between water and heart deaths.", sources: [src("Am J Epidemiol, 2002", 11978586), src("Dutch study, 2010", 20456812)] },
    { key: "fasting", atOz: 45.6, moji: "down", stat: "6 weeks", title: "Lower fasting blood sugar",
      body: "Adults who went from about 15 to 46 oz of water a day had slightly lower fasting blood sugar after 6 weeks.",
      caveat: "31 adults picked for high levels of a hormone tied to drinking too little. A pilot study with no comparison group.", sources: [src("J Clin Endocrinol Metab, 2019", 30566641)] },
    !male && { key: "uti", atOz: 50.7, moji: "shield", stat: "47%", title: "Fewer UTIs",
      body: "Women prone to UTIs who added 51 oz of water a day had 47% fewer of them over a year.",
      caveat: "A randomized trial of 140 women who drank little and had 3 or more UTIs a year. Some authors worked for a bottled water company.", sources: [src("JAMA Intern Med, 2018", 30285042)] },
    { key: "headache", atOz: 50.7, moji: "sun", stat: "47%", title: "Said their headaches felt much better",
      body: "People with regular headaches were asked to add 51 oz of water a day. After 3 months, 47% reported much improvement, compared with 25% of those who weren't.",
      caveat: "102 patients rating their own improvement. The number of headache days didn't change much.", sources: [src("Fam Pract, 2012", 22113647)] },
    { key: "regular", atOz: 67.6, moji: "leaf", stat: "68 oz", title: "Helps keep you regular",
      body: "Adults with constipation who drank 68 oz of water a day with a high-fiber diet went more often than those who ate the same fiber and drank as usual.",
      caveat: "117 adults with long-term constipation, all eating about 25 g of fiber a day.", sources: [src("Hepatogastroenterology, 1998", 9684123)] },
    { key: "stones", atOz: 67.6, moji: "shield", stat: "12 vs 27%", title: "Fewer repeat kidney stones",
      body: "People who'd had a kidney stone were asked to drink at least 68 oz of water a day. Over 5 years 12% had another, compared with 27% of those who weren't.",
      caveat: "A randomized trial of 199 people, all of whom had already had a stone.", sources: [src("Review of the 1996 trial", 38310269)] },
    !male && { key: "skin", atOz: 67.6, moji: "drop", stat: "30 days", title: "More hydrated skin",
      body: "Women who added about 68 oz of water a day for 30 days had measurably better hydrated skin, most of all those who usually drank less.",
      caveat: "A small study of 49 women, about 25 years old on average. It measured skin hydration, not wrinkles.", sources: [src("Clin Cosmet Investig Dermatol, 2015", 26345226)] },
    { key: "mood", atOz: 84.5, moji: "sun", stat: "3 days", title: "Less tired, less foggy",
      body: "People who usually drank about 34 oz of water a day felt less tired and less confused over just 3 days of drinking 85 oz.",
      caveat: "A small study of 30 low drinkers with no comparison group, funded by a bottled water company.", sources: [src("PLoS One, 2014", 24728141)] },
    { key: "switch", atOz: 84.5, moji: "sparkle", stat: "34%", title: "Quicker at switching tasks",
      body: "After 4 days of drinking 85 oz of water, kids aged 9 to 11 paid a 34% smaller memory cost when juggling two tasks than after 4 days of 17 oz.",
      caveat: "75 children. Two other thinking tests showed no change.", sources: [src("J Nutr, 2019", 31504690)] },
    { key: "ckd", kind: "habit", atOz: 108, moji: "shield", stat: "Half", title: "Half the odds of kidney disease",
      body: "Among adults over 50, those who took in the most fluid, about 108 oz a day from all drinks, had half the odds of chronic kidney disease.",
      caveat: "Two snapshot surveys, so they can't show which came first.", sources: [src("Nephrology, 2011", 21342326)] },

    // ---------------- Health, over the long run
    { key: "aging", kind: "habit", moji: "calendar", stat: "25 years", title: "Good hydration is linked to healthier aging",
      body: "NIH researchers followed 15,752 adults for 25 years. Those with signs of low hydration in midlife had a 39% higher risk of chronic disease.",
      caveat: "It measured sodium in the blood, not ounces of water, so it can't prove that drinking more prevents disease.", sources: [src("eBioMedicine, 2023", 36599719)] },
    { key: "failure", kind: "habit", moji: "heart", stat: "39%", title: "Looking after your heart for later",
      body: "Adults with signs of low hydration in midlife had a 39% higher risk of heart failure over the next 25 years.",
      caveat: "11,814 adults. It measured sodium in the blood, not water intake, so it can't prove cause.", sources: [src("Eur Heart J, 2022", 35348651)] },
    { key: "filter", kind: "habit", moji: "drop", stat: "6 years", title: "Kinder to your kidneys",
      body: "The more fluid people passed each day, the slower their kidney function declined: 0.5% a year in the highest group, compared with 1.3% in the lowest.",
      caveat: "Observational, in 2,148 adults, so it can't prove cause.", sources: [src("Clin J Am Soc Nephrol, 2011", 21885793)] },
    { key: "sharp", kind: "habit", moji: "sparkle", stat: "2 years", title: "Staying sharp as you age",
      body: "Older adults who were less hydrated lost a little more thinking ability over the next 2 years than those who were well hydrated.",
      caveat: "1,957 adults aged 55 to 75 with extra health risks. How much they said they drank wasn't linked to it.", sources: [src("BMC Med, 2023", 36882739)] },
    { key: "vessels", moji: "heart", stat: "27%", title: "Keeps your blood vessels flexible",
      body: "Losing about 2% of body weight in fluid cut young men's blood vessel function by 27% the next morning.",
      caveat: "A small lab study of 10 healthy men.", sources: [src("Eur J Nutr, 2017", 26864199)], tie: "Drinking steadily helps keep you clear of that." },
    { key: "stress", moji: "leaf", stat: "55%", title: "A calmer response to stress",
      body: "In a stress test, people who usually drink little had a 55% bigger jump in cortisol, a stress hormone, than people who drink plenty.",
      caveat: "32 healthy adults. Both groups felt just as anxious.", sources: [src("J Appl Physiol, 2025", 40803748)] },
    !male && { key: "migraine", moji: "sun", stat: "256 women", title: "Milder, shorter migraines",
      body: "Among women with migraine, those who drank more water had less severe, less frequent and shorter headaches.",
      caveat: "256 women at one point in time, so it can't show that water was the reason.", sources: [src("J Clin Neurosci, 2020", 32446809)] },
    { key: "pain", moji: "shield", stat: "1 day", title: "Aches can feel sharper when you're dry",
      body: "After a day of drinking less than usual, men were more sensitive to pain in a cold-water test.",
      caveat: "A preliminary study of 17 healthy men.", sources: [src("Psychophysiology, 2016", 26785699)] },
    { key: "eyes", moji: "drop", stat: "111 adults", title: "Your eyes notice too",
      body: "People with dry eyes tended to be less hydrated overall than people without them.",
      caveat: "111 hospital patients, 77 years old on average. A snapshot, so it can't show cause.", sources: [src("Invest Ophthalmol Vis Sci, 2012", 22952120)] },
    { key: "bathroom", moji: "leaf", stat: "7 vs 5", title: "Trips a week, if you get the idea",
      body: "Healthy men went about 7 times in a week of drinking plenty, and about 5 times in a week of drinking under 17 oz a day.",
      caveat: "8 men. The authors found no sign that drinking extra fixes long-term constipation.", sources: [src("Z Gastroenterol, 1990", 2288138)] },
    !female && { key: "smooth", moji: "leaf", stat: "2.4×", title: "Low on fluids, more likely backed up",
      body: "US men who took in the least fluid had 2.4 times the odds of constipation. Fiber made no clear difference.",
      caveat: "A snapshot of 9,373 adults. In women the link was much weaker.", sources: [src("Am J Gastroenterol, 2013", 23567352)] },
    { key: "donate", moji: "heart", stat: "21%", title: "Giving blood? Drink first",
      body: "Teens who drank 16 oz of water before giving blood had 21% fewer reactions, such as feeling faint.",
      caveat: "8,894 high school donations. First-time donors benefited most.", sources: [src("Transfusion, 2007", 17655598)] },
    { key: "headrush", moji: "up", stat: "28%", title: "Why you get a head rush",
      body: "When people stood up dehydrated after hours in the heat, blood flow to the brain dipped 28%. When they'd replaced their fluids, it dipped 20%.",
      caveat: "8 people who had lost 3% of body weight in sweat.", sources: [src("J Appl Physiol, 2006", 16916922)] },

    // ---------------- Mind
    { key: "focus", moji: "bolt", stat: "1.5%", title: "Topped up helps you stay sharp",
      body: `In lab studies, losing about 1.5% of body weight in fluid left people more tired and less focused.${ofBody(1.5, c.weightLbs)}`,
      caveat: "Small studies: 25 women and 26 men in their 20s, dehydrated by light exercise.", sources: [src("J Nutr, 2012", 22190027), src("Br J Nutr, 2011", 21736786)], tie: "Topping up through the day helps keep this on your side." },
    { key: "drive", moji: "target", stat: "2×", title: "Fewer slips behind the wheel",
      body: "On a 2-hour simulated drive, people made about twice as many small errors after a day of drinking too little.",
      caveat: "11 young men in a driving simulator, drinking a quarter of the recommended amount.", sources: [src("Physiol Behav, 2015", 25890276)], tie: "Worth having on board before your next long drive." },
    { key: "mind33", moji: "sparkle", stat: "33 studies", title: "Your attention runs on water",
      body: "Pooling 33 studies, dehydration hurt attention, planning and coordination, especially past 2% of body weight.",
      caveat: "The overall effect was small, and simple reaction time barely changed.", sources: [src("Med Sci Sports Exerc, 2018", 29933347)] },
    { key: "warmroom", moji: "sun", stat: "0.7%", title: "It doesn't take much to slip",
      body: "In a warm room, people who went 4 hours without a drink lost just 0.7% of body weight, and the more they lost, the worse their memory and focus. A 10 oz drink helped.",
      caveat: "101 people sitting at 86°F.", sources: [src("Am J Clin Nutr, 2016", 27510536)] },
    { key: "day", moji: "bed", stat: "24 hours", title: "Sleepy? It might be this",
      body: "After a day without drinks, women felt sleepier, more tired and less alert than when they drank normally.",
      caveat: "20 healthy women in a controlled study.", sources: [src("Br J Nutr, 2013", 22716932)] },
    { key: "foggy", moji: "hourglass", stat: "13 hours", title: "Thirst peaks, then goes quiet",
      body: "When people stopped drinking, thirst climbed for 13 hours, then leveled off, even as they kept getting drier. They reported headaches and less focus.",
      caveat: "15 healthy adults who went up to 37 hours without drinks.", sources: [src("Br J Nutr, 2004", 15182398)], tie: "Logging does the remembering for you." },
    { key: "bounce", moji: "up", stat: "Half", title: "Tiredness fades fast once you drink",
      body: "Men who'd gone 36 hours without water rated their fatigue about half as high an hour after rehydrating, and their memory and attention improved.",
      caveat: "12 college students, with no comparison group. Nobody needs to go that long without water.", sources: [src("Int J Environ Res Public Health, 2019", 31146326)] },
    { key: "pilots", moji: "rocket", stat: "40 pilots", title: "Sharper in the cockpit",
      body: "Pilots who drank little and got dehydrated scored worse on flight performance and spatial tests than pilots who stayed hydrated.",
      caveat: "40 healthy pilots in one study.", sources: [src("Mil Med, 2013", 23820354)] },
    { key: "brainwork", moji: "bolt", stat: "10 teens", title: "A dry brain works harder",
      body: "In brain scans, dehydrated teens got the same puzzle scores, but their brains had to work harder to get them.",
      caveat: "10 healthy teens, dehydrated by sweaty exercise.", sources: [src("Hum Brain Mapp, 2011", 20336685)] },
    { key: "kids", moji: "crew", stat: "Ages 7–9", title: "It works on kids too",
      body: "Children who had an extra drink of water did better on visual attention tests than those who didn't.",
      caveat: "58 children in one session.", sources: [src("Appetite, 2009", 19501780)], tie: "A good excuse to pour two glasses." },
    female && { key: "calmer", moji: "sun", stat: "8 vs 19", title: "Brighter mood overall",
      body: "Young women who took in the most water scored 8 on a mood scale where lower is better. Those who took in the least scored 19.",
      caveat: "120 women over 5 days, counting water in food and all drinks. It can't show that water was the reason.", sources: [src("Appetite, 2015", 25963107)] },
    { key: "shift", moji: "hourglass", stat: "36%", title: "Even doctors start the day dry",
      body: "36% of nurses and doctors were already dehydrated when their shift began, and those who were did worse on short-term memory tests.",
      caveat: "88 staff at one teaching hospital.", sources: [src("Clin Nutr, 2016", 26216194)], tie: "You're keeping track, which most people don't." },
    { key: "work", moji: "sun", stat: "7 in 10", title: "Most people working in the heat are dry",
      body: "70% of workers in hot jobs across Europe showed signs of dehydration. In the lab, that level hurt math and coordination once people got hot.",
      caveat: "139 workers, and lab tests on 8 men.", sources: [src("PLoS One, 2018", 30356308)] },

    // ---------------- Good to know
    okWeight(c.weightLbs) && { key: "gallons", moji: "wave", stat: `${oz((c.weightLbs * 0.607) / 8.34)} gal`, title: "That's how much water is in you",
      body: "Water makes up about 61% of body weight, going by careful measurements with labeled water.",
      caveat: "An average from 36 people, so yours will differ a little.", sources: [src("Eur J Appl Physiol, 2012", 21997675)], tie: "You're helping keep it topped up." },
    { key: "renew", kind: "habit", moji: "wave", stat: "50 days", title: "A whole new you, in water",
      body: "Your body swaps out all of its water in about 50 days, so what you drink today really does become part of you.",
      caveat: "Estimated from 36 people tracked for 10 days.", sources: [src("Eur J Appl Physiol, 2012", 21997675)] },
    { key: "lean", moji: "dumbbell", stat: "73%", title: "You're mostly water where it counts",
      body: "Everything in your body that isn't fat, muscle included, is about 73% water. That holds across mammals.",
      caveat: "From a review of body composition research.", sources: [src("Am J Clin Nutr, 1999", 10232621)] },
    { key: "coffee", moji: "coffee", stat: "4 cups", title: "Yes, your coffee counts",
      body: "Coffee drinkers were just as hydrated after 3 days of 4 cups a day as after 3 days of the same amount of water.",
      caveat: "50 men who already drank coffee every day.", sources: [src("PLoS One, 2014", 24416202)], tie: "That's why Fathom counts it toward your goal." },
    { key: "tea", moji: "tea", stat: "1 serving", title: "Tea and coffee won't dry you out",
      body: "A review found that the caffeine in a normal serving of tea, coffee or soda doesn't make you lose extra fluid.",
      caveat: "Big doses, around 250 mg or more at once, can if you're not used to caffeine.", sources: [src("J Hum Nutr Diet, 2003", 19774754)] },
    { key: "bubbles", moji: "sparkling", stat: "Same", title: "Sparkling works as well as still",
      body: "Over 4 hours, sparkling water, tea, coffee and cola left people about as hydrated as still water did.",
      caveat: "72 men who each drank about a liter in 30 minutes.", sources: [src("Am J Clin Nutr, 2016", 26702122)], tie: "Drink the one you like best." },
    { key: "milk", moji: "milk", stat: "1.5×", title: "Milk sticks around longer",
      body: "Two hours after drinking, people had held on to about 1.5 times as much fluid from milk as from water.",
      caveat: "72 men, each drinking about a liter in 30 minutes.", sources: [src("Am J Clin Nutr, 2016", 26702122)] },
    { key: "food", moji: "leaf", stat: "27%", title: "Some of your water is on your plate",
      body: "In the UK about 27% of people's water comes from food. In France it's 36%.",
      caveat: "From national food surveys, which rely on people reporting what they ate.", sources: [src("Nutrients, 2016", 27754402)], tie: "Fruit, vegetables and soup all help." },
    { key: "color", moji: "sun", stat: "2 shades", title: "Your own hydration gauge",
      body: "Drinking about 38 oz more a day went with urine 2 shades lighter on an 8-shade chart.",
      caveat: "238 healthy adults. Vitamins and some foods change the color too.", sources: [src("Eur J Nutr, 2016", 26286348)], tie: "Pale yellow is a good sign." },
    { key: "thirst", moji: "hourglass", stat: "Age 67+", title: "Thirst fades as you get older",
      body: "After a day without water, healthy men aged 67 to 75 felt less thirsty and drank less than men aged 20 to 31, even though their blood was more concentrated.",
      caveat: "7 older and 7 younger men.", sources: [src("N Engl J Med, 1984", 6472364)], tie: "A habit now does the job thirst won't later." },
    { key: "nudge", moji: "tap", stat: "4 in 10", title: "Thirst isn't a perfect guide",
      body: "Walking for hours in desert heat, about 40% of young men fell more than 2% behind on fluid, even with cool water always at hand.",
      caveat: "33 men in a simulated desert.", sources: [src("Aviat Space Environ Med, 1989", 2730485)], tie: "Logging helps you stay ahead of it." },
    { key: "cool", moji: "sparkling", stat: "50%", title: "Keep it cold and you'll drink more",
      body: "People drank about 50% more when their drinks were cool or cold rather than warm.",
      caveat: "Pooled from 5 studies, all during exercise.", sources: [src("Int J Sport Nutr Exerc Metab, 2012", 22693241)], tie: "An easy trick for the next one." },
    { key: "yours", moji: "wave", stat: "5,604", title: "Your needs really are your own",
      body: "Scientists tracked water use in 5,604 people across 23 countries. Body size, activity, heat and humidity all changed how much people needed.",
      caveat: "It measured how much water people used, not how much is best.", sources: [src("Science, 2022", 36423296)], tie: "That's why your goal moves with your day." },
    { key: "schoolkids", moji: "crew", stat: "54.5%", title: "More than half of kids run dry",
      body: "More than half of US children and teens weren't well hydrated in a national survey. Each extra glass of water a day was linked to lower odds of it.",
      caveat: "4,134 young people, judged from a single urine sample.", sources: [src("Am J Public Health, 2015", 26066941)] },
    { key: "karaoke", moji: "party", stat: "20 singers", title: "Karaoke night tip",
      body: "Amateur singers who took water and short breaks between songs could keep singing significantly longer than those who didn't.",
      caveat: "20 singers. They got water and rest together, so it can't separate the two.", sources: [src("J Voice, 2003", 12825654)] },
    { key: "forest", moji: "leaf", stat: "4 for 4", title: "Hard work goes quicker",
      body: "Forest workers all took longer to finish the same job on days they drank less water.",
      caveat: "Just 4 workers, followed over 8 working days.", sources: [src("Appl Ergon, 2004", 14985138)] },

    // ---------------- Training
    { key: "strength", kind: "train", sport: /lift|weight|strength|crossfit|functional/i, moji: "dumbbell", stat: "8%", title: "Keep more reps in the tank",
      body: "Being dehydrated cut muscle endurance by about 8% and strength by about 5.5%, across 28 studies.",
      caveat: "Trained people lost less, and jumping ability didn't drop.", sources: [src("Sports Med, 2015", 26178327)] },
    { key: "burst", kind: "train", sport: /crossfit|hiit|functional|circuit|box/i, moji: "bolt", stat: "10%", title: "Those last hard seconds",
      body: "All-out efforts lasting 30 seconds to 2 minutes drop by about 10% when you're dehydrated.",
      caveat: "From a review. Studies vary in how they were done. Strength fell less, about 2%.", sources: [src("Sports Med, 2007", 17887814)] },
    { key: "legs", kind: "train", sport: /lift|weight|strength|leg/i, moji: "dumbbell", stat: "38 sec", title: "Your muscles last longer",
      body: "Doing leg extensions to exhaustion, people lasted 251 seconds hydrated and 213 seconds dehydrated.",
      caveat: "10 active adults who had lost 4% of body weight. Peak strength didn't change.", sources: [src("J Appl Physiol, 1998", 9609781)] },
    { key: "run", kind: "train", sport: /\brun|jog/i, moji: "shoe", stat: "2.5 min", title: "Faster over 12K",
      body: "Racing 12 km on a hot trail, runners finished about 2.5 minutes sooner when they were better hydrated.",
      caveat: "17 runners in the heat. They were down about 2% of body weight on the faster run and 4% on the slower one.", sources: [src("J Athl Train, 2010", 20210618)] },
    { key: "fivek", kind: "train", sport: /\brun|jog|track/i, moji: "shoe", stat: "1.3 min", title: "Quicker over 5K",
      body: "Men ran 5K about 1.3 minutes slower, and 10K about 2.6 minutes slower, when they started out dehydrated.",
      caveat: "8 men, dehydrated with a medication rather than by sweating.", sources: [src("Med Sci Sports Exerc, 1985", 4033401)] },
    { key: "sprint", kind: "train", sport: /sprint|baseball|softball|track/i, moji: "rocket", stat: "0.2 sec", title: "Hold your speed for longer",
      body: "By the last set of 30-meter sprints, hydrated players were 0.2 seconds faster than when they were dehydrated.",
      caveat: "8 college baseball players who had lost 3% of body weight.", sources: [src("J Strength Cond Res, 2015", 25774626)] },
    { key: "ride", kind: "train", sport: /cycl|bik|spin|ride/i, moji: "bolt", stat: "6.5%", title: "Finish your ride stronger",
      body: "After 50 minutes of hard cycling, men finished a performance test 6.5% faster when they'd drunk plenty along the way.",
      caveat: "8 trained men. Carbs helped by about the same amount.", sources: [src("Med Sci Sports Exerc, 1995", 7723643)] },
    { key: "watts", kind: "train", sport: /cycl|bik|spin|ride/i, moji: "bolt", stat: "30 watts", title: "It isn't all in your head",
      body: "Cyclists didn't know if they were hydrated or not. They still averaged 30 watts more in their last time trial when they were.",
      caveat: "11 male cyclists in dry heat. A second blinded study also found a drop, about 8%.", sources: [src("Scand J Med Sci Sports, 2019", 30659665), src("Physiol Rep, 2017", 28637708)] },
    { key: "threemin", kind: "train", sport: /cycl|bik|spin|ride/i, moji: "hourglass", stat: "+3 min", title: "Go hard for longer",
      body: "At the end of an hour in the heat, cyclists who had been drinking held a hard pace for 9.8 minutes. Without drinks they managed 6.8.",
      caveat: "6 trained cyclists. The drink had a little salt in it.", sources: [src("Int J Sports Med, 1994", 8002117)] },
    { key: "pulse", kind: "train", moji: "heart", stat: "3 bpm", title: "Same workout, less strain on your heart",
      body: `Exercising in the heat, heart rate ran about 3 beats a minute higher for every 1% of body weight lost in sweat.${ofBody(1, c.weightLbs)}`,
      caveat: "A review of 20 studies, all in temperatures above 80°F.", sources: [src("J Strength Cond Res, 2014", 24736771)] },
    { key: "pump", kind: "train", moji: "heart", stat: "4.8%", title: "More blood with every beat",
      body: "In the heat, the heart pumped 4.8% less blood per beat for each 1% of body weight lost in sweat.",
      caveat: "8 trained male cyclists. In the cold the drop was about half that.", sources: [src("Am J Physiol, 2000", 10666060)] },
    { key: "keepup", kind: "train", moji: "bottle", stat: "2 hours", title: "Drink as you go, stay cooler",
      body: "Over 2 hours of cycling in the heat, body temperature and heart rate rose least in people who replaced most of what they sweated.",
      caveat: "8 trained cyclists at 91°F.", sources: [src("J Appl Physiol, 1992", 1447078)] },
    { key: "heat", kind: "train", moji: "sun", stat: "23%", title: "Hot days are when it matters most",
      body: "Starting out dehydrated cut cycling output by 23% at 104°F, but only about 3% at 50°F.",
      caveat: "32 men who had lost 4% of body weight. The drop on cool days could be chance.", sources: [src("J Appl Physiol, 2010", 20378704)] },
    { key: "icy", kind: "train", moji: "sparkling", stat: "12 min", title: "Cold drinks buy you time",
      body: "In hot, humid conditions, men cycled for 64 minutes with cold drinks and 52 minutes with warm ones.",
      caveat: "8 men at 95°F.", sources: [src("Med Sci Sports Exerc, 2008", 18685527)] },
    { key: "hoops", kind: "train", sport: /basket/i, moji: "trophy", stat: "6 shots", title: "The difference in a basketball game",
      body: "Players made 6 fewer shots in a simulated game when they were 2% dehydrated, and their sprints and slides were slower too.",
      caveat: "17 male players, after 3 hours of walking in 104°F heat.", sources: [src("Med Sci Sports Exerc, 2007", 17596779)] },
    { key: "court", kind: "train", sport: /basket/i, moji: "target", stat: "11 hoopers", title: "Fewer lapses late in the game",
      body: "After a simulated basketball game, hydrated players reacted faster and had fewer lapses in attention than dehydrated ones.",
      caveat: "11 male players, tested after walking in 104°F heat.", sources: [src("Med Sci Sports Exerc, 2007", 17545888)] },
    { key: "touch", kind: "train", sport: /soccer/i, moji: "trophy", stat: "5%", title: "Keep your touch for 90 minutes",
      body: "Soccer players' ball skills slipped 5% after 90 minutes of running without drinks. With drinks, they held steady.",
      caveat: "9 semi-professional players.", sources: [src("J Sports Sci, 1999", 10585169)] },
    { key: "passing", kind: "train", sport: /soccer/i, moji: "target", stat: "40 players", title: "Smarter passes",
      body: "Dehydrated soccer players made worse passing decisions over a full match than hydrated ones.",
      caveat: "40 male players over two games with extra time.", sources: [src("Res Q Exerc Sport, 2018", 30015580)] },
    { key: "golf", kind: "train", sport: /golf/i, moji: "target", stat: "15 yards", title: "Longer, straighter golf shots",
      body: "Golfers hit the ball about 15 yards farther, and closer to the target, when they were hydrated.",
      caveat: "7 low-handicap players, tested after 12 hours without fluids.", sources: [src("J Strength Cond Res, 2012", 22190159)] },
    { key: "aim", kind: "train", sport: /cricket|baseball|tennis|softball/i, moji: "target", stat: "36 balls", title: "Aim goes before power does",
      body: "Dehydrated cricket bowlers threw just as fast, but their accuracy dropped.",
      caveat: "7 skilled bowlers who had lost 2.8% of body weight.", sources: [src("J Sci Med Sport, 2001", 11548917)] },
    { key: "stick", kind: "train", sport: /hockey|lacrosse/i, moji: "bolt", stat: "2%", title: "Quicker decisions on the field",
      body: "Elite field hockey players took longer to make decisions when they started 2% dehydrated.",
      caveat: "8 elite women. Drinking freely during play brought it back.", sources: [src("Scand J Med Sci Sports, 2012", 20973829)] },
    { key: "row", kind: "train", sport: /row/i, moji: "wave", stat: "22 sec", title: "Catching up isn't the same",
      body: "Rowers who dried out for a day, then drank for 2 hours to catch up, were still 22 seconds slower over a 7-minute row.",
      caveat: "8 elite rowers who had also cut back on food.", sources: [src("Med Sci Sports Exerc, 1993", 8107542)] },
    { key: "pool", kind: "train", sport: /swim/i, moji: "wave", stat: "13 oz", title: "Yes, you sweat in the pool",
      body: "Young swimmers lost about 13 oz of sweat in a 2-hour practice, and 78% were already under-hydrated when they got in.",
      caveat: "46 swimmers, about 13 years old on average.", sources: [src("J Strength Cond Res, 2016", 26907836)] },
    { key: "ice", kind: "train", sport: /hockey|skat/i, moji: "sparkling", stat: "68 oz/hr", title: "What an NHL player sweats",
      body: "NHL players lost about 68 oz of sweat an hour in practice, on ice.",
      caveat: "77 NHL players. Yours will be a lot less unless you skate like that.", sources: [src("Int J Sport Nutr Exerc Metab, 2019", 31141409)] },
    { key: "gridiron", kind: "train", sport: /^football|american football/i, moji: "trophy", stat: "72 oz/hr", title: "What a football player sweats",
      body: "Football players lost about 72 oz of sweat an hour in hot preseason practice, more than runners in the same heat.",
      caveat: "10 football players and 5 runners.", sources: [src("Br J Sports Med, 2005", 15793087)] },
    { key: "sweat", kind: "train", moji: "drop", stat: "41 oz/hr", title: "What a workout can take out of you",
      body: "Across 506 athletes, the average sweat loss was about 41 oz an hour. The range was huge, from 9 to 194.",
      caveat: "Many sports, in cool to very hot conditions.", sources: [src("J Sports Sci, 2016", 26070030)], tie: "Weigh in before and after to learn yours." },
    { key: "ready", kind: "train", moji: "crew", stat: "2 in 3", title: "Most athletes show up dry",
      body: "Two in three college athletes were already under-hydrated before practice started.",
      caveat: "263 athletes at one university, judged from a single urine sample.", sources: [src("J Athl Train, 2009", 19911089)], tie: "What you drink now sets up your next session." },

    // ---------------- Recovery
    { key: "hrv", kind: "train", moji: "heart", stat: "HRV", title: "Rehydrating helps it bounce back",
      body: "Four hours after a very sweaty workout, athletes who didn't rehydrate had a clear drop in heart rate variability. Those who did rehydrate didn't.",
      caveat: "14 college athletes who had lost over 3% of body weight. Wearables use HRV as one sign of recovery.", sources: [src("Nutr Hosp, 2014", 25726222)] },
    { key: "replace", kind: "train", moji: "bottle", stat: "15 oz", title: "For every pound you sweat off",
      body: "Weigh yourself before and after a hard workout. Each pound lost is about 15 oz of fluid, and it takes a little more than that to fully rehydrate.",
      caveat: "From a study of 12 men. Spread it over a few hours. Salt, in food or a drink, helps you hold on to it.", sources: [src("Med Sci Sports Exerc, 1996", 8897383)] },
    { key: "sore", kind: "train", moji: "shoe", stat: "7%", title: "Less sore the next day",
      body: "After a downhill run in the heat, people who stayed hydrated had less leg pain and about 7% less muscle tenderness than those who didn't.",
      caveat: "10 men. The others had lost 3.3% of body weight.", sources: [src("J Athl Train, 2005", 16404450)] },
    { key: "cramp", kind: "train", moji: "salt", stat: "+ salt", title: "After a big sweat, add some salt",
      body: "After a very sweaty run, plain water left muscles easier to cramp. A drink with electrolytes did the opposite.",
      caveat: "10 men, with cramps set off by electrical pulses rather than exercise.", sources: [src("BMJ Open Sport Exerc Med, 2019", 30899546)], tie: "Something salty with your water helps you hold on to it." },
    { key: "chocolate", kind: "train", moji: "milk", stat: "5 hours", title: "Milk is a solid recovery drink",
      body: "After a sweaty workout, people stayed hydrated for 5 hours with low-fat milk. With water or a sports drink, they'd dipped again within about an hour.",
      caveat: "11 people drinking 1.5 times what they'd sweated out.", sources: [src("Br J Nutr, 2007", 17459189)] },

    // ---------------- Sleep
    { key: "shortnight", when: (x) => shortNight(x) || (x.body?.lastNight?.sleep_hours == null && x.hour < 11), moji: "bed", stat: "59%", title: "Short nights and low hydration go together",
      body: "US adults who slept 6 hours had 59% higher odds of being under-hydrated than those who slept 8. After a short night, start with a glass.",
      caveat: "A snapshot, so it can't say which causes which. In Chinese adults the figure was 42%.", sources: [src("Sleep, 2019", 30395316)] },
    { key: "nighttrips", when: (x) => x.hour >= 14, moji: "moon", stat: "3.6 → 2.7", title: "Fewer bathroom trips a night",
      body: "People who often got up at night cut their trips after 4 weeks of new habits, including limiting fluids. Getting your water in earlier leaves less for bedtime.",
      caveat: "56 patients who changed four habits at once, with no comparison group. Drinking earlier is our suggestion, not something they tested.", sources: [src("J Urol, 2010", 20643422)] },
  ];
  return all.filter((b): b is Benefit => !!b && (b.atOz == null || b.atOz <= c.goalOz));
}

// ---------------------------------------------------------------- the person's own numbers
/** Nights needed on each side before we compare them. */
export const MIN_NIGHTS = 5;
const avg = (xs: number[]) => xs.reduce((a, x) => a + x, 0) / xs.length;
const dayBefore = (ymd: string) => new Date(Date.parse(ymd + "T12:00:00Z") - 864e5).toISOString().slice(0, 10);

/** Two wearables on one day become one row: the first non-null value of each, WHOOP first. */
export function mergeHealthDays(rows: (HealthDay & { provider: string })[]): HealthDay[] {
  const byDay = new Map<string, HealthDay>();
  const num = (v: number | null | undefined) => (v == null ? null : Number(v));
  for (const r of [...rows].sort((a, b) => Number(b.provider === "whoop") - Number(a.provider === "whoop"))) {
    const d = byDay.get(r.local_day);
    byDay.set(r.local_day, {
      local_day: r.local_day, sleep_hours: d?.sleep_hours ?? num(r.sleep_hours),
      recovery_score: d?.recovery_score ?? num(r.recovery_score), resting_hr: d?.resting_hr ?? num(r.resting_hr),
    });
  }
  return [...byDay.values()];
}

/** How sleep and recovery looked on nights after a goal day compared with other logged days. Reports it whichever way it goes. */
export function comparePatterns(nights: HealthDay[], daily: { date: string; oz: number; logs: number; goal: number }[]): Pattern[] {
  const days = new Map(daily.map((d) => [d.date, d]));
  const out: Pattern[] = [];
  const add = (key: Pattern["key"], get: (n: HealthDay) => number | null, fmt: (n: number) => string, min: number, higherIsBetter: boolean) => {
    const after: number[] = [], other: number[] = [];
    for (const n of nights) {
      const v = get(n), d = days.get(dayBefore(n.local_day));
      if (v == null || !d || !d.logs) continue; // a day with no logs is unknown, not a miss
      (d.oz >= d.goal ? after : other).push(v);
    }
    if (after.length < MIN_NIGHTS || other.length < MIN_NIGHTS) return;
    const diff = (avg(after) - avg(other)) * (higherIsBetter ? 1 : -1);
    out.push({ key, after: fmt(avg(after)), other: fmt(avg(other)), nights: after.length + other.length,
      verdict: diff >= min ? "better" : diff <= -min ? "worse" : "same" });
  };
  add("recovery", (n) => n.recovery_score, (v) => `${Math.round(v)}%`, 3, true);
  add("resting_hr", (n) => n.resting_hr, (v) => `${Math.round(v)} bpm`, 1, false);
  add("sleep", (n) => n.sleep_hours, fmtHours, 0.25, true);
  return out;
}

export function fmtHours(h: number) {
  const m = Math.round(h * 60);
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

// ---------------------------------------------------------------- the one stat Home shows
/** What this device has shown and what's been read, so facts stay fresh. */
export type WhyMemory = {
  day: string;
  /** Today's fact for each step, so it holds still between drinks and comes back after an undo. */
  picks: Record<string, string>;
  /** Facts opened today: the box stays quiet for these. */
  read: string[];
  /** Every fact ever shown: [last day shown, last day read or ""]. */
  seen: Record<string, [string, string]>;
};
export const EMPTY_MEMORY: WhyMemory = { day: "", picks: {}, read: [], seen: {} };

export type WhyStat = {
  /** The fact, and the step of the day it's for. */
  key: string; slot: string;
  moji: MojiName; stat: string; title: string;
  /** Where today stands: "45 oz of water so far". */
  now: string;
  /** Ties the finding to today's intake. */
  lead: string;
  body: string; caveat: string;
  sources: { label: string; href: string }[];
  /** What brings the next stat, or null when pointing at another drink would be wrong. */
  next: string | null;
};

const EPS = 0.05; // three 16.9 oz bottles is 50.7, give or take float error
/** Past this hour we don't dangle another drink before bed. */
const LATE = 21;
/** A fact that was shown but never opened can come back after this many days. */
const UNREAD_REST = 7;

const dayNumber = (ymd: string) => Math.floor(Date.parse(ymd + "T12:00:00Z") / 864e5) || 0;
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const pick = <T,>(xs: T[], seed: string) => xs[hash(seed) % xs.length];

/** Which stat of the day this many drinks is on. The first drink always brings a new one; after that two in three do.
 *  With the first drink and the goal always counting, that's about 75% of a day's drinks. */
export function stepFor(drinks: number, today: string) {
  let step = Math.min(1, drinks);
  for (let i = 2; i <= drinks; i++) if ((i + dayNumber(today)) % 3) step++;
  return step;
}

function ownBenefit(c: BenefitContext): Benefit[] {
  const p = c.body?.patterns.find((x) => x.verdict === "better");
  if (!p) return [];
  const name = { recovery: "recovery", resting_hr: "resting heart rate", sleep: "sleep" }[p.key];
  return [{
    key: "own", kind: "habit", moji: p.key === "sleep" ? "bed" : "heart", stat: p.after, title: `Your ${name} after goal days`,
    body: `After your other days it's ${p.other}. Both are averages from your own last ${p.nights} tracked nights.`,
    caveat: "Other things change too, like training and stress, so treat it as a pattern, not proof.", sources: [],
  }];
}

/** How well a fact suits this moment. Only decides between facts that are equally fresh. */
function fit(b: Benefit, c: BenefitContext, slot: string): number {
  if (b.key === "own") return 5;
  if (b.key === "shortnight" && shortNight(c)) return 6;
  if (b.key === "nighttrips" && c.hour >= 19) return 4;
  if (c.workout && b.sport?.test(c.workout.activity ?? "")) return 5;
  if (slot === "0") return b.kind === "first" ? 4 : b.kind === "train" ? 0 : 1;
  if (slot === "goal" && b.kind === "habit") return 4;
  if (b.atOz != null) return 2 + b.atOz / 200; // the closest to where they are now
  if (b.kind === "train") return c.workout ? 3 : 0;
  return 1;
}

function choose(list: Benefit[], c: BenefitContext, slot: string, mem: WhyMemory): Benefit {
  const today = dayNumber(c.today);
  const used = new Set(mem.day === c.today ? Object.values(mem.picks) : []);
  const ok = list.filter((b) => (b.atOz == null || c.waterOz >= b.atOz - EPS) && (b.maxOz == null || c.waterOz <= b.maxOz + EPS) && (!b.when || b.when(c)));
  const open = ok.filter((b) => !used.has(b.key));
  const rank = (b: Benefit): number[] => {
    const s = mem.seen[b.key], tie = hash(c.today + b.key) / 2 ** 32;
    if (!s) return [0, -fit(b, c, slot), tie]; // never shown
    if (!s[1] && today - dayNumber(s[0]) >= UNREAD_REST) return [1, dayNumber(s[0]), -fit(b, c, slot), tie]; // shown, never opened
    return [2, dayNumber(s[1] > s[0] ? s[1] : s[0]), -fit(b, c, slot), tie]; // longest ago first
  };
  const less = (a: number[], b: number[]) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i]; return false; };
  return (open.length ? open : ok).map((b) => ({ b, r: rank(b) })).reduce((m, x) => (less(x.r, m.r) ? x : m)).b;
}

/** Today's workout in words: "45 min of running". */
function workoutText(w: NonNullable<BenefitContext["workout"]>) {
  const a = w.activity ?? "";
  const name = !a || /^(workout|apple health exercise)$/i.test(a) ? "exercise" : a.toLowerCase();
  return w.minutes ? `${Math.round(w.minutes)} min of ${name}` : `Today's ${name}`;
}

function leadFor(b: Benefit, c: BenefitContext, slot: string): string {
  const had = `${oz(c.todayOz)} oz`, water = `${oz(c.waterOz)} oz`, seed = c.today + slot;
  const and = (line: string) => (b.tie ? `${line} ${b.tie}` : line);
  const slept = c.body?.lastNight?.sleep_hours, score = c.body?.lastNight?.recovery_score;

  // Nothing logged yet: always a reason to have the first glass, never a telling-off.
  if (slot === "0") {
    if (c.dayOver) return "Tomorrow can start with one easy glass.";
    if (b.key === "shortnight" && slept != null) return `You slept ${fmtHours(slept)}. One glass is an easy first win today.`;
    if (b.key === "glass" && c.hour < 12) return "Your first glass of the day could be working before you've finished breakfast.";
    if (b.key === "reaction") return "You've gone all night without a drink. Your first glass is a great place to start.";
    if (c.hour < 12) return pick(["Nothing logged yet, so today's first win is one glass away.", "A fresh day. One glass gets it going.", "Pour one glass and you're under way."], seed);
    if (c.hour < 19) return pick(["It's a good time for a glass.", "One glass gets today going.", "Your first glass is an easy win."], seed);
    return "There's still time for a glass this evening.";
  }

  // Goal hit: a payoff, and nothing that asks for more.
  if (slot === "goal") {
    const early = Math.min(100, Math.floor((c.earlyOz / Math.max(1, c.goalOz)) * 100));
    if (b.key === "own") return "Today counts as one of them.";
    if (b.key === "nighttrips" && early >= 75) return `You had ${early}% of your goal in before 7 PM. Nice timing.`;
    if (c.workout && b.kind === "train") return `${workoutText(c.workout)}, and your goal is done too.`;
    return and(c.weekGoalDays >= 2 ? `That's ${c.weekGoalDays} goal days this week. The habit is what counts.` : "You hit your goal. Days like today are how the habit gets built.");
  }

  switch (b.key) {
    case "own": return c.dayOver ? "Tomorrow is a fresh chance to add another." : "Hit your goal and today joins them.";
    case "sip": return "You've started, and that already counts.";
    case "glucose": if (c.waterOz <= 34.5) return `Your ${water} puts today in this range. Make it a daily habit and you're in this group.`; break;
    case "kidney": return `Your ${water} today is ${Math.floor((c.waterOz + EPS) / 16.9)} bottles' worth.`;
    case "heart": return `Your ${water} today is ${Math.floor((c.waterOz + EPS) / 8)} glasses. Make it a daily habit and you're in this group.`;
    case "shortnight": if (slept != null) return `You slept ${fmtHours(slept)}, and you're already ${had} in.`; break;
    case "hrv": if (score != null) return `Your recovery is ${Math.round(score)}% today, and you're already ${had} in.`; break;
  }
  if (b.atOz != null) return `You've had ${water} of water today, so you've reached the amount in this study.`;
  if (c.workout && b.kind === "train") return and(`${workoutText(c.workout)} and ${had} in. Good to have on board while you recover.`);
  const pct = Math.min(99, Math.floor((c.todayOz / Math.max(1, c.goalOz)) * 100));
  return and(pick([
    `You're ${had} in, ${pct}% of today's goal.`,
    pct >= 50 ? `You're past halfway today, with ${had} in.` : `You're ${had} in, and it all adds up.`,
    b.kind === "train" ? `You're ${had} in. That's a good base for your next workout.` : `That's ${had} so far today.`,
  ], seed));
}

/** The finding for right now, given what this device has already shown. */
export function whyStat(c: BenefitContext, mem: WhyMemory): WhyStat {
  const list = [...benefitsFor(c), ...ownBenefit(c)];
  const slot = c.todayOz >= c.goalOz ? "goal" : String(c.todayOz > 0 ? stepFor(Math.max(1, c.drinks), c.today) : 0);
  const kept = mem.day === c.today ? mem.picks[slot] : undefined;
  const b = list.find((x) => x.key === kept && (x.atOz == null || c.waterOz >= x.atOz - EPS)) ?? choose(list, c, slot, mem);
  return {
    key: b.key, slot, moji: b.moji, stat: b.stat, title: b.title,
    now: slot === "goal" ? "Goal hit" : slot === "0" ? "Your first glass" : b.atOz != null ? `${oz(c.waterOz)} oz of water so far` : `${oz(c.todayOz)} oz so far`,
    lead: leadFor(b, c, slot), body: b.body, caveat: b.caveat, sources: b.sources,
    next: slot === "goal" ? "That's all of today's. A new one is waiting tomorrow."
      : c.dayOver || c.hour >= LATE ? null
      : slot === "0" ? "Log your first drink to see the next one."
      : stepFor(c.drinks + 1, c.today) > stepFor(c.drinks, c.today) ? "Your next drink brings a new one." : "A new one is coming up soon.",
  };
}

/** Notes that a stat was put on screen, and whether it was opened. */
export function remember(mem: WhyMemory, today: string, s: Pick<WhyStat, "key" | "slot">, opened: boolean): WhyMemory {
  const m = mem.day === today ? mem : { ...mem, day: today, picks: {}, read: [] };
  return {
    day: today, picks: { ...m.picks, [s.slot]: s.key }, read: opened && !m.read.includes(s.key) ? [...m.read, s.key] : m.read,
    seen: { ...m.seen, [s.key]: [today, opened ? today : m.seen[s.key]?.[1] ?? ""] },
  };
}
