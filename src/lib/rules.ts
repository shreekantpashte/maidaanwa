// The auction rules in words. Used by the rules page, the captain's "I accept" screen and docs/RULES.md (npm run rules),
// always with the numbers of that auction, so the text can never disagree with what the database enforces.
export type RuleNumbers = { purse: number; max_bid: number; reserve: number; base_a: number; base_b: number; base_c: number; step_low: number; step_from: number; step_high: number; timer: number };
export const DEFAULTS: RuleNumbers = { purse: 1000, max_bid: 400, reserve: 20, base_a: 100, base_b: 50, base_c: 20, step_low: 10, step_from: 200, step_high: 20, timer: 15 };
export const LANGS = [['en', 'English'], ['hi', 'हिंदी'], ['mr', 'मराठी']] as const;
export type Lang = (typeof LANGS)[number][0];

type Section = { h: string; items: string[] };
export function rules(n: RuleNumbers, lang: Lang): Section[] {
  // example: a team with 7 places buys two players at the limit
  const left = Math.max(0, n.purse - 2 * n.max_bid), exMax = Math.min(n.max_bid, left - 4 * n.reserve);
  const ex = exMax > 0;
  if (lang === 'hi') return [
    { h: 'पॉइंट्स', items: [
      `हर टीम को ${n.purse} पॉइंट्स मिलते हैं। ये असली पैसे नहीं हैं।`,
      `शुरुआती कीमत: Group A ${n.base_a}, Group B ${n.base_b}, Group C ${n.base_c}।`,
      `${n.step_from} तक हर बोली ${n.step_low} से बढ़ती है, उसके बाद ${n.step_high} से।`,
      'बचे हुए पॉइंट्स की नीलामी के बाद कोई कीमत नहीं है, इसलिए उन्हें समझदारी से इस्तेमाल करें।'] },
    { h: 'सीमाएँ', items: [
      `एक खिलाड़ी पर ज़्यादा से ज़्यादा ${n.max_bid} पॉइंट्स। जो टीम पहले ${n.max_bid} की बोली लगाती है, खिलाड़ी उसी का।`,
      `हर खाली जगह के लिए ${n.reserve} पॉइंट्स बचे रहते हैं, ताकि हर टीम पूरी बन सके।${ex ? ` उदाहरण: 7 खिलाड़ी लेने हैं और 2 खिलाड़ी ${n.max_bid}-${n.max_bid} में लिए। ${left} बचे, 5 और लेने हैं, तो अगली बोली ${exMax} से ज़्यादा नहीं हो सकती।` : ''}`,
      'सभी टीमों के लिए खिलाड़ियों की अधिकतम संख्या बराबर है। कप्तान इसमें नहीं गिने जाते।',
      'Group A के खिलाड़ी बराबर बाँटे जाते हैं। कोई एक टीम सभी को नहीं खरीद सकती।'] },
    { h: 'बोली', items: [
      'अगला खिलाड़ी ऐप random चुनता है: पहले Group A, फिर B, फिर C। आयोजक नहीं चुन सकता।',
      `पहली बोली के लिए ${n.timer * 2} सेकंड। हर बोली के बाद घड़ी फिर ${n.timer} सेकंड से शुरू होती है। समय खत्म होने पर सबसे ऊँची बोली जीतती है।`,
      'लगाई हुई बोली वापस नहीं ली जा सकती। देर से आई बोली नहीं गिनी जाती।',
      'दो टीमें एक साथ दबाएँ तो जो बोली पहले पहुँची वही गिनी जाती है।'] },
    { h: 'जो खिलाड़ी नहीं बिके', items: [
      `वे अंत में एक बार और आते हैं, कीमत ${n.reserve} से।`,
      'फिर भी न बिकें तो ऐप random draw से, 0 पॉइंट्स में, टीम देता है: पहले वह टीम जिसमें उस Group के सबसे कम खिलाड़ी हों। हर खिलाड़ी को टीम मिलती है।'] },
    { h: 'पारदर्शिता', items: [
      'हर बोली, उसका समय और हर टीम के बचे पॉइंट्स सबको लाइव दिखते हैं। ऐप में कोई रिकॉर्ड बदल या मिटा नहीं सकता।',
      'बिक्री सिर्फ़ गलती होने पर रद्द होती है, और कारण सबको दिखता है।',
      'कप्तान का फ़ोन न चले तो आयोजक उसके कहने पर बोली लगा सकता है। वह "आयोजक ने लगाई" लिखकर दिखती है।',
      'हर टीम का लिंक सिर्फ़ एक फ़ोन पर चलता है। नया लिंक बनाना भी रिकॉर्ड में दिखता है।',
      'इंटरनेट की दिक्कत हो तो तुरंत आयोजक को बताएँ। वह नीलामी रोक सकता है। आयोजक का फ़ैसला अंतिम है।'] },
  ];
  if (lang === 'mr') return [
    { h: 'पॉइंट्स', items: [
      `प्रत्येक टीमला ${n.purse} पॉइंट्स मिळतात. हे खरे पैसे नाहीत.`,
      `सुरुवातीची किंमत: Group A ${n.base_a}, Group B ${n.base_b}, Group C ${n.base_c}.`,
      `${n.step_from} पर्यंत प्रत्येक बोली ${n.step_low} ने वाढते, त्यानंतर ${n.step_high} ने.`,
      'उरलेल्या पॉइंट्सना लिलावानंतर काही किंमत नाही, म्हणून ते विचार करून वापरा.'] },
    { h: 'मर्यादा', items: [
      `एका खेळाडूवर जास्तीत जास्त ${n.max_bid} पॉइंट्स. जी टीम आधी ${n.max_bid} ची बोली लावते, खेळाडू तिचाच.`,
      `प्रत्येक रिकाम्या जागेसाठी ${n.reserve} पॉइंट्स राखून ठेवले जातात, म्हणजे प्रत्येक टीम पूर्ण होईल.${ex ? ` उदाहरण: 7 खेळाडू घ्यायचे आहेत आणि 2 खेळाडू प्रत्येकी ${n.max_bid} ला घेतले. ${left} उरले, अजून 5 घ्यायचे आहेत, म्हणून पुढची बोली ${exMax} पेक्षा जास्त असू शकत नाही.` : ''}`,
      'सर्व टीमसाठी खेळाडूंची कमाल संख्या समान आहे. कर्णधार यात मोजले जात नाहीत.',
      'Group A चे खेळाडू समान वाटले जातात. एकच टीम सगळ्यांना विकत घेऊ शकत नाही.'] },
    { h: 'बोली', items: [
      'पुढचा खेळाडू ॲप random निवडते: आधी Group A, मग B, मग C. आयोजक निवडू शकत नाही.',
      `पहिल्या बोलीसाठी ${n.timer * 2} सेकंद. प्रत्येक बोलीनंतर घड्याळ पुन्हा ${n.timer} सेकंदांपासून सुरू होते. वेळ संपल्यावर सर्वात मोठी बोली जिंकते.`,
      'लावलेली बोली मागे घेता येत नाही. उशिरा आलेली बोली मोजली जात नाही.',
      'दोन टीमनी एकाच वेळी दाबले तर जी बोली आधी पोहोचली तीच मोजली जाते.'] },
    { h: 'न विकले गेलेले खेळाडू', items: [
      `ते शेवटी आणखी एकदा येतात, किंमत ${n.reserve} पासून.`,
      'तरीही विकले गेले नाहीत तर ॲप random draw ने, 0 पॉइंट्समध्ये, टीम देते: आधी ती टीम जिच्याकडे त्या Group चे सर्वात कमी खेळाडू आहेत. प्रत्येक खेळाडूला टीम मिळते.'] },
    { h: 'पारदर्शकता', items: [
      'प्रत्येक बोली, तिची वेळ आणि प्रत्येक टीमचे उरलेले पॉइंट्स सर्वांना लाइव्ह दिसतात. ॲपमध्ये कोणीही नोंद बदलू किंवा पुसू शकत नाही.',
      'विक्री फक्त चूक झाल्यास रद्द होते, आणि कारण सर्वांना दिसते.',
      'कर्णधाराचा फोन चालला नाही तर आयोजक त्याच्या सांगण्यावरून बोली लावू शकतो. ती "आयोजकाने लावली" अशी दिसते.',
      'प्रत्येक टीमची लिंक फक्त एकाच फोनवर चालते. नवीन लिंक बनवणेही नोंदीत दिसते.',
      'इंटरनेटची अडचण आल्यास लगेच आयोजकाला सांगा. तो लिलाव थांबवू शकतो. आयोजकाचा निर्णय अंतिम आहे.'] },
  ];
  return [
    { h: 'Points', items: [
      `Every team gets ${n.purse} points. They are not real money.`,
      `Base price: Group A ${n.base_a}, Group B ${n.base_b}, Group C ${n.base_c}.`,
      `Each bid goes up by ${n.step_low} until ${n.step_from}, then by ${n.step_high}.`,
      'Points left over are worth nothing after the auction, so use them wisely.'] },
    { h: 'Limits', items: [
      `At most ${n.max_bid} points for one player. The first team to bid ${n.max_bid} gets the player.`,
      `${n.reserve} points are kept for every empty place, so each team can be completed.${ex ? ` Example: a team needs 7 players and buys 2 at ${n.max_bid} each. It has ${left} left and 5 to buy, so its next bid cannot be above ${exMax}.` : ''}`,
      'The most players a team can buy is the same for all teams. Captains are not counted.',
      'Group A players are shared equally. No single team can buy them all.'] },
    { h: 'Bidding', items: [
      'The app picks the next player at random: Group A first, then B, then C. The organiser cannot choose.',
      `There are ${n.timer * 2} seconds for the first bid. After every bid the clock starts again from ${n.timer} seconds. When it ends, the highest bid wins.`,
      'A bid cannot be taken back. A late bid does not count.',
      'If two teams press together, the bid that arrives first counts.'] },
    { h: 'Unsold players', items: [
      `They come back once at the end, starting at ${n.reserve}.`,
      'If still unsold, the app places them by a random draw for 0 points, first in the team with the fewest players of that group. Every player gets a team.'] },
    { h: 'Transparency', items: [
      'Everyone can see every bid, its time and the points each team has left, live. Nobody can change or delete the record in the app.',
      'A sale is cancelled only for a mistake, and everyone sees the reason.',
      'If a captain\'s phone fails, the organiser can bid when the captain asks. It is shown as "entered by organiser".',
      'Each team\'s link works on one phone only. Making a new link is also shown in the record.',
      'If your internet fails, tell the organiser at once. They can pause the auction. The organiser\'s decision is final.'] },
  ];
}
