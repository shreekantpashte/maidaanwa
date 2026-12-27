// The auction rules in words. Used by the rules page, the captain's "I accept" screen and docs/RULES.md (npm run rules),
// always with the numbers of that auction, so the text can never disagree with what the database enforces.
export type RuleNumbers = { purse: number; max_bid: number; reserve: number; squad: number; bases: number[]; step_low: number; step_from: number; step_high: number; timer: number; draw?: boolean };
/** Prices and steps that fit any team size (6 to 15 players) and 1 to 10 groups. More players per team = lower prices, so the money lasts.
 *  A team that buys one equal share of every group at base price spends about a third of its money. */
export function autoRules(purse: number, squad: number, groups: number) {
  const step = Math.max(1, Math.round(purse / 100)), near = (x: number) => Math.max(1, Math.round(x / step)) * step;
  const top = near(.7 * purse / squad), low = near(.14 * purse / squad);
  const bases = Array.from({ length: groups }, (_, i) => Math.round(low + (top - low) * (groups === 1 ? .5 : 1 - i / (groups - 1)) ** 1.415));
  return { purse, squad, bases, reserve: low, max_bid: Math.round(.4 * purse), step_low: step, step_from: Math.round(.2 * purse), step_high: 2 * step };
}
export const DEFAULTS: RuleNumbers = { ...autoRules(1000, 7, 3), timer: 15 };
/** Amounts are in steps of ₹10,000: 10 = 1 lakh, 1000 = 1 crore. The fixed space keeps amount and unit on one line. */
const UNITS = { en: ['Lakh', 'Cr'], hi: ['लाख', 'करोड़'], mr: ['लाख', 'कोटी'] };
export const rupees = (n: number, lang: Lang = 'en') => n === 1000 ? `₹1\u00a0${UNITS[lang][1]}` : `₹${n / 10}\u00a0${UNITS[lang][0]}`;
export const LANGS = [['en', 'English'], ['hi', 'हिंदी'], ['mr', 'मराठी']] as const;
export type Lang = (typeof LANGS)[number][0];

type Section = { h: string; items: string[] };
/** Lucky draw: no money, no bids. The same rules as supabase/draw.sql. */
const DRAW: Record<Lang, Section[]> = {
  en: [
    { h: 'How it works', items: ['There is no money and no bidding. Players are on hidden cards, and nobody can see who is on which card: not the captains and not the organiser.', 'The app shuffles the cards when the draw starts.', 'When it is your turn, tap any closed card on your phone. The player on it joins your team at once.'] },
    { h: 'Fair teams', items: ['Group A is opened first, then B, and so on.', 'The team with the fewest players chooses next. If teams are equal, the app picks the turn by chance.', 'All teams get the same number of players, or one apart, in total and in every group. Each team has 6 to 15 players. Captains are not counted.'] },
    { h: 'Transparency', items: ['Everyone sees every card, its time and all teams live. Nobody can change or delete the record in the app.', 'An opened card stays. Nobody can draw again to get another player.', 'If a captain’s phone fails, the organiser can open a card for that team. The app then picks the card by chance, and it is shown as “opened by organiser”.', 'Each team’s link works on one phone only. The organiser’s decision is final.'] }],
  hi: [
    { h: 'यह कैसे चलता है', items: ['इसमें पैसे और बोली नहीं हैं। खिलाड़ी बंद कार्डों पर हैं, और किस कार्ड पर कौन है यह किसी को नहीं दिखता: न कप्तान को, न आयोजक को।', 'ड्रॉ शुरू होते ही ऐप कार्ड फेंट देता है।', 'अपनी बारी आने पर अपने फ़ोन पर कोई भी बंद कार्ड दबाएँ। उस पर जो खिलाड़ी है, वह तुरंत आपकी टीम में आ जाता है।'] },
    { h: 'बराबर टीमें', items: ['पहले Group A के कार्ड खुलते हैं, फिर B के, और इसी तरह आगे।', 'जिस टीम में सबसे कम खिलाड़ी हैं, वह पहले चुनती है। टीमें बराबर हों तो बारी ऐप random तय करता है।', 'सभी टीमों को बराबर खिलाड़ी मिलते हैं, ज़्यादा से ज़्यादा एक का फ़र्क, कुल मिलाकर भी और हर Group में भी। हर टीम में 6 से 15 खिलाड़ी। कप्तान इसमें नहीं गिने जाते।'] },
    { h: 'पारदर्शिता', items: ['हर कार्ड, उसका समय और सभी टीमें सबको लाइव दिखती हैं। ऐप में कोई रिकॉर्ड बदल या मिटा नहीं सकता।', 'खुला हुआ कार्ड नहीं बदलता। दूसरा खिलाड़ी पाने के लिए कोई फिर से कार्ड नहीं खोल सकता।', 'कप्तान का फ़ोन न चले तो आयोजक उस टीम का कार्ड खोल सकता है। तब कार्ड ऐप random चुनता है, और वह "आयोजक ने खोला" लिखकर दिखता है।', 'हर टीम का लिंक सिर्फ़ एक फ़ोन पर चलता है। आयोजक का फ़ैसला अंतिम है।'] }],
  mr: [
    { h: 'हे कसे चालते', items: ['यात पैसे आणि बोली नाही. खेळाडू बंद कार्डांवर आहेत, आणि कोणत्या कार्डावर कोण आहे हे कोणालाच दिसत नाही: कर्णधाराला नाही आणि आयोजकालाही नाही.', 'ड्रॉ सुरू होताच ॲप कार्डे मिसळते.', 'तुमची पाळी आल्यावर तुमच्या फोनवर कोणतेही बंद कार्ड दाबा. त्यावरचा खेळाडू लगेच तुमच्या टीममध्ये येतो.'] },
    { h: 'समान टीम', items: ['आधी Group A ची कार्डे उघडतात, मग B ची, आणि असेच पुढे.', 'ज्या टीममध्ये सर्वात कमी खेळाडू आहेत ती आधी निवडते. टीम समान असतील तर पाळी ॲप random ठरवते.', 'सर्व टीमना समान खेळाडू मिळतात, जास्तीत जास्त एकाचा फरक, एकूण आणि प्रत्येक Group मध्येही. प्रत्येक टीममध्ये 6 ते 15 खेळाडू. कर्णधार यात मोजले जात नाहीत.'] },
    { h: 'पारदर्शकता', items: ['प्रत्येक कार्ड, त्याची वेळ आणि सर्व टीम सर्वांना लाइव्ह दिसतात. ॲपमध्ये कोणीही नोंद बदलू किंवा पुसू शकत नाही.', 'उघडलेले कार्ड बदलत नाही. दुसरा खेळाडू मिळवण्यासाठी कोणीही पुन्हा कार्ड उघडू शकत नाही.', 'कर्णधाराचा फोन चालला नाही तर आयोजक त्या टीमचे कार्ड उघडू शकतो. तेव्हा कार्ड ॲप random निवडते, आणि ते "आयोजकाने उघडले" असे दिसते.', 'प्रत्येक टीमची लिंक फक्त एकाच फोनवर चालते. आयोजकाचा निर्णय अंतिम आहे.'] }],
};
export function rules(n: RuleNumbers, lang: Lang): Section[] {
  if (n.draw) return DRAW[lang];
  // example: a team that needs `squad` players buys two at the limit
  const left = Math.max(0, n.purse - 2 * n.max_bid), exMax = Math.min(n.max_bid, left - (n.squad - 3) * n.reserve);
  const base = n.bases.map((x, i) => `Group ${'ABCDEFGHIJ'[i]} ${rupees(x, lang)}`).join(', ');
  const ex = exMax > 0, m = (x: number) => rupees(x, lang);
  if (lang === 'hi') return [
    { h: 'रुपये', items: [
      `हर टीम को ${m(n.purse)} मिलते हैं। ये सिर्फ़ खेल के रुपये हैं, असली पैसे नहीं।`,
      `शुरुआती कीमत: ${base}।`,
      `${m(n.step_from)} तक हर बोली ${m(n.step_low)} से बढ़ती है, उसके बाद ${m(n.step_high)} से।`,
      'बचे हुए रुपयों की नीलामी के बाद कोई कीमत नहीं है, इसलिए उन्हें समझदारी से इस्तेमाल करें।'] },
    { h: 'सीमाएँ', items: [
      `एक खिलाड़ी पर ज़्यादा से ज़्यादा ${m(n.max_bid)}। जो टीम पहले ${m(n.max_bid)} की बोली लगाती है, खिलाड़ी उसी का।`,
      `हर खाली जगह के लिए ${m(n.reserve)} बचे रहते हैं, ताकि हर टीम पूरी बन सके।${ex ? ` उदाहरण: ${n.squad} खिलाड़ी लेने हैं और 2 खिलाड़ी ${m(n.max_bid)} प्रति खिलाड़ी में लिए। ${m(left)} बचे, ${n.squad - 2} और लेने हैं, तो अगली बोली ${m(exMax)} से ज़्यादा नहीं हो सकती।` : ''}`,
      'सभी टीमों को बराबर खिलाड़ी मिलते हैं, ज़्यादा से ज़्यादा एक का फ़र्क। हर टीम में 6 से 15 खिलाड़ी। कप्तान इसमें नहीं गिने जाते।',
      'हर Group के खिलाड़ी टीमों में बराबर बाँटे जाते हैं। कोई टीम किसी Group में अपने हिस्से से ज़्यादा नहीं खरीद सकती।'] },
    { h: 'बोली', items: [
      'अगला खिलाड़ी ऐप random चुनता है: पहले Group A, फिर B, और इसी तरह आगे। आयोजक नहीं चुन सकता।',
      `पहली बोली के लिए ${n.timer * 2} सेकंड। हर बोली के बाद घड़ी फिर ${n.timer} सेकंड से शुरू होती है। समय खत्म होने पर सबसे ऊँची बोली जीतती है।`,
      'लगाई हुई बोली वापस नहीं ली जा सकती। देर से आई बोली नहीं गिनी जाती।',
      'दो टीमें एक साथ दबाएँ तो जो बोली पहले पहुँची वही गिनी जाती है।'] },
    { h: 'जो खिलाड़ी नहीं बिके', items: [
      `वे अंत में एक बार और आते हैं, कीमत ${m(n.reserve)} से।`,
      'फिर भी न बिकें तो ऐप random draw से, ₹0 में, टीम देता है: पहले वह टीम जिसमें उस Group के सबसे कम खिलाड़ी हों। हर खिलाड़ी को टीम मिलती है।'] },
    { h: 'पारदर्शिता', items: [
      'हर बोली, उसका समय और हर टीम के बचे रुपये सबको लाइव दिखते हैं। ऐप में कोई रिकॉर्ड बदल या मिटा नहीं सकता।',
      'बिक्री सिर्फ़ गलती होने पर रद्द होती है, और कारण सबको दिखता है।',
      'कप्तान का फ़ोन न चले तो आयोजक उसके कहने पर बोली लगा सकता है। वह "आयोजक ने लगाई" लिखकर दिखती है।',
      'हर टीम का लिंक सिर्फ़ एक फ़ोन पर चलता है। नया लिंक बनाना भी रिकॉर्ड में दिखता है।',
      'इंटरनेट की दिक्कत हो तो तुरंत आयोजक को बताएँ। वह नीलामी रोक सकता है। आयोजक का फ़ैसला अंतिम है।'] },
  ];
  if (lang === 'mr') return [
    { h: 'रुपये', items: [
      `प्रत्येक टीमला ${m(n.purse)} मिळतात. हे फक्त खेळातले रुपये आहेत, खरे पैसे नाहीत.`,
      `सुरुवातीची किंमत: ${base}.`,
      `${m(n.step_from)} पर्यंत प्रत्येक बोली ${m(n.step_low)} ने वाढते, त्यानंतर ${m(n.step_high)} ने.`,
      'उरलेल्या रुपयांना लिलावानंतर काही किंमत नाही, म्हणून ते विचार करून वापरा.'] },
    { h: 'मर्यादा', items: [
      `एका खेळाडूवर जास्तीत जास्त ${m(n.max_bid)}. जी टीम आधी ${m(n.max_bid)} ची बोली लावते, खेळाडू तिचाच.`,
      `प्रत्येक रिकाम्या जागेसाठी ${m(n.reserve)} राखून ठेवले जातात, म्हणजे प्रत्येक टीम पूर्ण होईल.${ex ? ` उदाहरण: ${n.squad} खेळाडू घ्यायचे आहेत आणि 2 खेळाडू प्रत्येकी ${m(n.max_bid)} ला घेतले. ${m(left)} उरले, अजून ${n.squad - 2} घ्यायचे आहेत, म्हणून पुढची बोली ${m(exMax)} पेक्षा जास्त असू शकत नाही.` : ''}`,
      'सर्व टीमना समान खेळाडू मिळतात, जास्तीत जास्त एकाचा फरक. प्रत्येक टीममध्ये 6 ते 15 खेळाडू. कर्णधार यात मोजले जात नाहीत.',
      'प्रत्येक Group चे खेळाडू टीममध्ये समान वाटले जातात. कोणतीही टीम एका Group मध्ये आपल्या वाट्यापेक्षा जास्त खेळाडू विकत घेऊ शकत नाही.'] },
    { h: 'बोली', items: [
      'पुढचा खेळाडू ॲप random निवडते: आधी Group A, मग B, आणि असेच पुढे. आयोजक निवडू शकत नाही.',
      `पहिल्या बोलीसाठी ${n.timer * 2} सेकंद. प्रत्येक बोलीनंतर घड्याळ पुन्हा ${n.timer} सेकंदांपासून सुरू होते. वेळ संपल्यावर सर्वात मोठी बोली जिंकते.`,
      'लावलेली बोली मागे घेता येत नाही. उशिरा आलेली बोली मोजली जात नाही.',
      'दोन टीमनी एकाच वेळी दाबले तर जी बोली आधी पोहोचली तीच मोजली जाते.'] },
    { h: 'न विकले गेलेले खेळाडू', items: [
      `ते शेवटी आणखी एकदा येतात, किंमत ${m(n.reserve)} पासून.`,
      'तरीही विकले गेले नाहीत तर ॲप random draw ने, ₹0 मध्ये, टीम देते: आधी ती टीम जिच्याकडे त्या Group चे सर्वात कमी खेळाडू आहेत. प्रत्येक खेळाडूला टीम मिळते.'] },
    { h: 'पारदर्शकता', items: [
      'प्रत्येक बोली, तिची वेळ आणि प्रत्येक टीमचे उरलेले रुपये सर्वांना लाइव्ह दिसतात. ॲपमध्ये कोणीही नोंद बदलू किंवा पुसू शकत नाही.',
      'विक्री फक्त चूक झाल्यास रद्द होते, आणि कारण सर्वांना दिसते.',
      'कर्णधाराचा फोन चालला नाही तर आयोजक त्याच्या सांगण्यावरून बोली लावू शकतो. ती "आयोजकाने लावली" अशी दिसते.',
      'प्रत्येक टीमची लिंक फक्त एकाच फोनवर चालते. नवीन लिंक बनवणेही नोंदीत दिसते.',
      'इंटरनेटची अडचण आल्यास लगेच आयोजकाला सांगा. तो लिलाव थांबवू शकतो. आयोजकाचा निर्णय अंतिम आहे.'] },
  ];
  return [
    { h: 'Money', items: [
      `Every team gets ${m(n.purse)}. It is pretend money for the game, not real money.`,
      `Base price: ${base}.`,
      `Each bid goes up by ${m(n.step_low)} until ${m(n.step_from)}, then by ${m(n.step_high)}.`,
      'Money left over is worth nothing after the auction, so use it wisely.'] },
    { h: 'Limits', items: [
      `At most ${m(n.max_bid)} for one player. The first team to bid ${m(n.max_bid)} gets the player.`,
      `${m(n.reserve)} is kept for every empty place, so each team can be completed.${ex ? ` Example: a team needs ${n.squad} players and buys 2 at ${m(n.max_bid)} each. It has ${m(left)} left and ${n.squad - 2} to buy, so its next bid cannot be above ${m(exMax)}.` : ''}`,
      'All teams get the same number of players, or one apart. Each team has 6 to 15 players. Captains are not counted.',
      'The players of every group are shared equally. No team can buy more than its share of a group.'] },
    { h: 'Bidding', items: [
      'The app picks the next player at random: Group A first, then B, and so on. The organiser cannot choose.',
      `There are ${n.timer * 2} seconds for the first bid. After every bid the clock starts again from ${n.timer} seconds. When it ends, the highest bid wins.`,
      'A bid cannot be taken back. A late bid does not count.',
      'If two teams press together, the bid that arrives first counts.'] },
    { h: 'Unsold players', items: [
      `They come back once at the end, starting at ${m(n.reserve)}.`,
      'If still unsold, the app places them by a random draw for ₹0, first in the team with the fewest players of that group. Every player gets a team.'] },
    { h: 'Transparency', items: [
      'Everyone can see every bid, its time and the money each team has left, live. Nobody can change or delete the record in the app.',
      'A sale is cancelled only for a mistake, and everyone sees the reason.',
      'If a captain\'s phone fails, the organiser can bid when the captain asks. It is shown as "entered by organiser".',
      'Each team\'s link works on one phone only. Making a new link is also shown in the record.',
      'If your internet fails, tell the organiser at once. They can pause the auction. The organiser\'s decision is final.'] },
  ];
}
