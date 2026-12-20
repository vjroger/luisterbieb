'use strict';
/* Luisterbieb Play Hub (🎲 Play):
   - 1-scan QR Auto-Link with End-to-End Encryption (AES-256-GCM over MQTT WebSockets + BroadcastChannel)
   - URL (#hash deflate-raw) & Email (mailto:) standalone sharing fallback
   - Mutual Consent & Hard-Limits Engine (My Boundaries: 1x No = excluded across all games)
   - 8 Games:
     1. 🔮 8-Ball (Lucky Page / Shake)
     2. 🃏 Tarot (3-Card Spread with Lock & Redraw)
     3. 🎡 Wheel & 🎰 3-Reel Jackpot
     4. 🔥 Blind Swipe & Secret Match
     5. 💌 Secret Role & Dirty Talk Rehearsal Room
     6. 🕵️ Spicy Tip (Undercover Bedroom Move, 4-Option Guess & Keepers Playbook)
     7. 🏆 Sex Quiz (Mixed Know-Your-Partner + Sexology Trivia + Hints/Homework + 3-Wish Raffle)
     8. 🧬 Profile (5-Dimension Erotic Archetype & Chemistry Comparison — no winner)
*/
window.LBPlay = (() => {
  const LIMITS = [
    ['anal', '🍑', 'Anal play'],
    ['pegging', '🔌', 'Pegging & strap-on'],
    ['oral', '🍭', 'Oral & deepthroat'],
    ['bondage', '🪢', 'Bondage & restraints'],
    ['blindfold', '🙈', 'Blindfold & sensory'],
    ['impact', '👋', 'Spanking & impact'],
    ['domsub', '⛓', 'Dom / Sub & control'],
    ['rough_talk', '😈', 'Explicit / rough talk'],
    ['roleplay', '🎭', 'Roleplay & characters'],
    ['toys', '📳', 'Sex toys & props'],
    ['temp', '🧊', 'Ice, heat & food'],
    ['edging', '⏳', 'Edging & denial'],
    ['public', '👀', 'Semi-public & outdoor'],
    ['media', '🪞', 'Mirror, photos & texts']
  ];

  const GAMES = [
    ['8ball', '🔮', '8-Ball'],
    ['tarot', '🃏', 'Tarot'],
    ['wheel', '🎡', 'Wheel'],
    ['swipe', '🔥', 'Swipe'],
    ['role', '💌', 'Secret Role'],
    ['tip', '🕵️', 'Spicy Tip'],
    ['quiz', '🏆', 'Sex Quiz'],
    ['profile', '🧬', 'Profile']
  ];

  const WHEEL_SLICES = [
    { key: 'position', icon: '🤸‍♀️', label: 'Position', color: '#8f2944' },
    { key: 'dare', icon: '🎲', label: 'Dare', color: '#2b3240' },
    { key: 'spark', icon: '💆‍♀️', label: 'Foreplay', color: '#6b2d5c' },
    { key: 'line', icon: '👄', label: 'Dirty Talk', color: '#382c4a' },
    { key: 'role', icon: '🎭', label: 'Mini-Role', color: '#a83856' },
    { key: 'wild', icon: '🔥', label: 'Wildcard', color: '#c4512d' },
    { key: 'free', icon: '👑', label: 'Your Choice', color: '#264653' },
    { key: 'tease', icon: '💋', label: 'Slow Tease', color: '#5b2a42' }
  ];

  /* ---------- Built-in instant fallback starter deck (works offline & before Drive loads) ---------- */
  const FALLBACK_DECK = {
    version: 5,
    positions: [
      { id: 'fb_p1', kind: 'position', title: 'The Stocking Filler: Thigh-Highs & Stilettos On', text: 'She wears only lace thigh-high stockings, garter straps, and stiletto heels—nothing comes off. Hook her stiletto-clad ankles high over your shoulders (or bind her wrists with a spare nylon stocking) for ultra-deep penetration.', nsfw: 4, limits: ['bondage'], bookId: '1w2ynGovscD8P-CkJLnMsCKKUvONJWVxg', bookTitle: 'The Little Bit Naughty Book of Wild Sex Positions', page: 21 },
      { id: 'fb_p2', kind: 'position', title: 'Bound Over-the-Ottoman Arch', text: 'Drape the submissive torso-down across a padded ottoman or bed edge so hips and buttocks are presented high. Restrain wrists forward while alternating warm spanks, lubed rimming/plug teasing, and deep rear entry.', nsfw: 4, limits: ['bondage', 'domsub', 'impact', 'anal'], bookId: '1XFd8suedMPseEi4V1WhqGd_j2D5Y24wK', bookTitle: '50 Ways to Play: BDSM for Nice People', page: 19 },
      { id: 'fb_p3', kind: 'position', title: 'Double-Fullness Vibe + Backdoor Spoon', text: 'Lie in tight side-by-side spooning with top leg lifted: slide a well-lubed slim vibrating butt plug (or your shaft) slowly into the ass while pressing a wand vibrator steadily against the clit/perineum.', nsfw: 5, limits: ['anal', 'toys'], bookId: '1glWtcCUjPDUFjOYhXoi4nrDBK0GkNlWU', bookTitle: 'Tickle My Tush: Mild-to-Wild Analplay', page: 114 },
      { id: 'fb_p4', kind: 'position', title: 'Kitchen Counter / Dining Table Edge Mount', text: 'Lift her straight onto the cool kitchen counter or dining table edge at standing hip height in a hiked-up short skirt (zero panties)—lean her back on her palms or bend her forward across the counter for fierce non-bedroom angles.', nsfw: 4, limits: [], bookId: '1w2ynGovscD8P-CkJLnMsCKKUvONJWVxg', bookTitle: 'The Little Bit Naughty Book of Wild Sex Positions', page: 72 },
      { id: 'fb_p5', kind: 'position', title: 'Shibari: Overhead Single-Column Wrist Tie', text: 'Wrap three smooth wraps around both wrists (leaving two fingers of circulation room) and anchor the line to the headboard so your partner lies arched, exposed, and helpless while you tease.', nsfw: 4, limits: ['bondage', 'domsub', 'edging'], bookId: '1vtvubZdu7cOCbL301D-BnS0RaiJV1NT8', bookTitle: 'One Rope, Two Knots & Three Ties (Shibari)', page: 11 },
      { id: 'fb_p6', kind: 'position', title: 'Elevated Velvet Arch', text: 'Place a firm pillow beneath the hips to tilt the pelvis upward for deep anterior G-spot pressure while keeping hands pinned above the pillow.', nsfw: 3, limits: [], bookId: '148VtQGDFg8nTCvhiz6CLSzCDkpll07hQ', bookTitle: '100 Hot Sex Positions', page: 24 }
    ],
    dares: [
      { id: 'fb_d1', kind: 'dare', title: '10-Count Over-the-Knee Spanking', text: 'Drape the submissive bare-bottomed across your lap. Deliver 10 deliberate open-palm spanks across the fleshy lower cheeks—rubbing warm figure-8 circles between smacks while they count "One, thank you…" aloud.', nsfw: 4, limits: ['impact', 'domsub'], bookId: '1SqxxrBF9iC75OyLXISBYY4GpGStPOcNd', bookTitle: 'The Adult Spanking and Discipline Handbook', page: 9 },
      { id: 'fb_d2', kind: 'dare', title: 'Crotchless Lace / Sheer Fishnet Fuck-Through', text: 'She slips into a crotchless lace teddy or sheer fishnet bodysuit with high heels. Tonight’s rule: not a single strap comes off—lick, plug, and fuck straight through the open crotch while the tight mesh stays on.', nsfw: 5, limits: [], bookId: '13bNQgY-9aRTOhPLB8H_kRNW1Nua1wYCb', bookTitle: 'Sex Games Bible', page: 52 },
      { id: 'fb_d3', kind: 'dare', title: 'Plugged & Edged Countdown', text: 'Warm a lubricated butt plug and ease it smoothly inside while kissing their neck. Once seated, bring them right to the brink of orgasm three times via oral or vibe—pulling back each time while the plug stays locked inside.', nsfw: 5, limits: ['anal', 'toys', 'edging'], bookId: '1glWtcCUjPDUFjOYhXoi4nrDBK0GkNlWU', bookTitle: 'Tickle My Tush: Mild-to-Wild Analplay', page: 93 },
      { id: 'fb_d4', kind: 'dare', title: 'Fogged-Up Parked Car Backseat After Dark', text: 'Drive to a dark secluded lane or empty top parking deck at night. She wears a coat over a micro-skirt with zero panties; climb into the backseat and straddle or bend across the seat until every window fogs up.', nsfw: 4, limits: ['public'], bookId: '13bNQgY-9aRTOhPLB8H_kRNW1Nua1wYCb', bookTitle: 'Sex Games Bible', page: 222 },
      { id: 'fb_d5', kind: 'dare', title: 'Micro-Skirt & Zero-Panties Bend-Over Inspection', text: 'She puts on her shortest tight skirt with nothing underneath, walks slowly past him, and bends all the way over the kitchen counter or sofa back to reveal she’s bare—staying bent over while he takes her right there.', nsfw: 4, limits: ['domsub'], bookId: '13bNQgY-9aRTOhPLB8H_kRNW1Nua1wYCb', bookTitle: 'Sex Games Bible', page: 32 },
      { id: 'fb_d6', kind: 'dare', title: 'Permission-to-Cum Protocol', text: 'For the rest of tonight, the submissive is strictly forbidden to climax without asking aloud: "May I cum, please?" Deny them twice right at 95% before granting release.', nsfw: 4, limits: ['domsub', 'edging'], bookId: '1XFd8suedMPseEi4V1WhqGd_j2D5Y24wK', bookTitle: '50 Ways to Play: BDSM for Nice People', page: 45 },
      { id: 'fb_d7', kind: 'dare', title: 'Midnight Balcony / Darkened Window Thrill', text: 'Kill all indoor lights so nobody outside can see in, press her bare breasts and palms flat against the cool window glass or balcony railing, and fuck her slowly from behind—silent moans only.', nsfw: 4, limits: ['public'], bookId: '165Vh6wObrpf9MIjllcu-908JzwjtrlYQ', bookTitle: 'The Ultimate Guide to Sexual Fantasy', page: 120 },
      { id: 'fb_d8', kind: 'dare', title: 'Five-Minute Tempo Rule', text: 'Set a 5-minute timer where neither of you is allowed to speed up past half-tempo, no matter how badly you beg for more.', nsfw: 3, limits: ['edging'] }
    ],
    sparks: [
      { id: 'fb_s1', kind: 'spark', title: 'Warm-Oil Booty & Perineum Melt', text: 'Knead warm oil or silicone lube deeply into both glutes face-down, parting their cheeks slowly to trace feather-light circles down the perineum and over the external anal rim without rushing inside.', nsfw: 3, limits: ['anal', 'temp'], bookId: '1glWtcCUjPDUFjOYhXoi4nrDBK0GkNlWU', bookTitle: 'Tickle My Tush', page: 45 },
      { id: 'fb_s2', kind: 'spark', title: 'Coat Over Only Stockings, Garters & Stilettos', text: 'She walks into the room wearing an open coat over nothing at all except thigh-high stockings, garter straps, and stiletto heels—parting the coat for 10 teasing seconds before backing up.', nsfw: 4, limits: [], bookId: '13bNQgY-9aRTOhPLB8H_kRNW1Nua1wYCb', bookTitle: 'Sex Games Bible', page: 33 },
      { id: 'fb_s3', kind: 'spark', title: 'Wrists-Behind-Back Kissing Torture', text: 'Bind both of your partner’s wrists loosely behind their back with a silk tie while kissing neck, nipples, and inner thighs for 4 minutes—they aren’t allowed to touch you back.', nsfw: 3, limits: ['bondage', 'edging'], bookId: '1XFd8suedMPseEi4V1WhqGd_j2D5Y24wK', bookTitle: '50 Ways to Play: BDSM for Nice People', page: 16 },
      { id: 'fb_s4', kind: 'spark', title: 'Lifted Onto the Kitchen Counter Oral Ambush', text: 'Skip the bedroom for warm-up: lift her onto the edge of the kitchen counter, hike her skirt up around her waist, hook her thighs over your shoulders, and go down on her right there.', nsfw: 4, limits: ['oral'], bookId: '13bNQgY-9aRTOhPLB8H_kRNW1Nua1wYCb', bookTitle: 'Sex Games Bible', page: 20 }
    ],
    scenarios: [
      {
        id: 'fb_sc1', kind: 'scenario', title: 'Stilettos, Fishnets & Slutty Runway Inspection', vibe: 'Shameless visual kink · Kept-on lingerie · Mirror & counter',
        setting: 'Full-length mirror, dim warm side-lighting, and a chair or kitchen counter cleared for action.',
        dresscode: 'For her: crotchless lace or sheer fishnet bodysuit, thigh-high stockings + garter belt, choker & highest heels (zero panties!).', nsfw: 5, limits: ['media'],
        roleA: { title: 'The Hungry VIP Director', persona: 'Seated back watching every strut, demanding slow turns and shameless poses before pulling her onto your lap or over the counter.', secretGoal: 'Command 3 slow poses and do NOT remove her heels or stockings when you slide inside.', tones: ['dominant', 'praise', 'explicit'] },
        roleB: { title: 'The Shameless Tease Model', persona: 'Owning every inch of the slutty outfit—flaunting bare skin through fishnets and making their jaw drop.', secretGoal: 'Bend over in your heels to prove zero panties underneath and dare them to ruin your lipstick.', tones: ['teasing', 'explicit', 'submissive'] },
        seal: 'Every piece of the outfit—heels, stockings, garters & fishnets—stays ON right through climax in front of the mirror!'
      },
      {
        id: 'fb_sc2', kind: 'scenario', title: 'Midnight Parked-Car Backseat Rendezvous', vibe: 'Adrenaline rush · Fogged windows · Skirt & no panties',
        setting: 'Drive after dark to a quiet secluded overlook, forest lane, or deserted top parking deck.',
        dresscode: 'For her: long coat over a micro-skirt, thigh-high stockings & heels with ZERO panties (optional: warmed butt plug in!).', nsfw: 4, limits: ['public'],
        roleA: { title: 'The Backseat Ravisher', persona: 'Hands sliding straight under her coat and skirt the second you park.', secretGoal: 'Pull her onto your lap or across the backseat while keeping groans hushed behind fogged glass.', tones: ['dominant', 'explicit', 'teasing'] },
        roleB: { title: 'The No-Panties Passenger', persona: 'Heart racing from the semi-public risk—revealing mid-drive you aren’t wearing underwear.', secretGoal: 'Guide their hand under your skirt right before you park so they feel how bare and wet you are.', tones: ['teasing', 'explicit', 'begging'] },
        seal: 'Keep the coat half-open around her shoulders and skirt hiked until every car window is steamed over!'
      },
      {
        id: 'fb_sc3', kind: 'scenario', title: 'The Over-the-Knee Discipline & Reward', vibe: 'Playful authority · Warm spanking · Melted surrender',
        setting: 'Dim bedroom or study chair, edge of the bed, and warm massage oil waiting nearby.',
        dresscode: 'For her: short tight skirt with zero panties underneath, unbuttoned blouse & stiletto heels.', nsfw: 4, limits: ['impact', 'domsub'],
        roleA: { title: 'The Calm Disciplinarian', persona: 'Measured, unhurried authority—every pause makes them anticipate the next warm smack.', secretGoal: 'Lift her skirt over your knee for 10 counted warm spanks before taking her from behind with heels still on.', tones: ['dominant', 'praise'] },
        roleB: { title: 'The Bratty Submissive', persona: 'Playfully defiant at first, flashing bare skin under your skirt until pulled over their lap.', secretGoal: 'Break one playful rule in the first 3 minutes to earn your spanking, then arch into every stroke.', tones: ['submissive', 'teasing'] },
        seal: 'Keep the skirt pushed around the waist and heels ON during deep rear-entry over the bed edge!'
      }
    ],
    lines: [
      { id: 'fb_l1', text: 'Put on those thigh-high stockings, your highest heels, and zero panties—and don’t take a single piece off.', phase: 'tease', tones: ['dominant', 'explicit'], nsfw: 4, limits: [] },
      { id: 'fb_l2', text: 'Hands behind your back and eyes on me—you don’t touch a thing until I say so.', phase: 'tease', tones: ['dominant'], nsfw: 4, limits: ['domsub'] },
      { id: 'fb_l3', text: 'I’m not wearing any panties under this skirt… lift it up and see how wet I already am.', phase: 'tease', tones: ['teasing', 'explicit'], nsfw: 4, limits: [] },
      { id: 'fb_l4', text: 'Count every single spank out loud for me—if you lose count, we start back at one.', phase: 'whisper', tones: ['dominant'], nsfw: 4, limits: ['impact', 'domsub'] },
      { id: 'fb_l5', text: 'Exhale for me right now… feel how effortlessly your ass opens around my finger when you let go.', phase: 'whisper', tones: ['explicit', 'sensual'], nsfw: 4, limits: ['anal'] },
      { id: 'fb_l6', text: 'Forget the bedroom—bend right over this kitchen counter before I lose control.', phase: 'during', tones: ['dominant', 'explicit'], nsfw: 4, limits: [] },
      { id: 'fb_l7', text: 'Don’t you dare cum yet. Say “Please may I cum” so I know how badly you need it.', phase: 'during', tones: ['dominant', 'explicit'], nsfw: 4, limits: ['domsub', 'edging'] },
      { id: 'fb_l8', text: 'Harder—hike my skirt higher, spank my ass, and take me right against this wall!', phase: 'during', tones: ['submissive', 'explicit'], nsfw: 5, limits: ['impact'] }
    ],
    reels: {
      who: [
        { id: 'w1', label: '👠 She in Stilettos, Thigh-Highs & Garters Only', nsfw: 4, limits: [] },
        { id: 'w2', label: '👗 She in Micro-Skirt & Zero Panties', nsfw: 4, limits: [] },
        { id: 'w3', label: '👙 She in Crotchless Lace / Fishnet Bodysuit', nsfw: 5, limits: [] },
        { id: 'w4', label: '⛓ You as Strict Dominant', nsfw: 4, limits: ['domsub'] },
        { id: 'w5', label: '🪢 Submissive Wrists Tied Overhead', nsfw: 4, limits: ['bondage', 'domsub'] },
        { id: 'w6', label: '🍑 Receiver Arching Face-Down', nsfw: 4, limits: ['anal'] },
        { id: 'w7', label: '🙈 Receiver Blindfolded & Helpless', nsfw: 3, limits: ['blindfold'] },
        { id: 'w8', label: '🔌 Strap-On / Role-Reversed Top', nsfw: 5, limits: ['anal', 'pegging', 'toys'] }
      ],
      act: [
        { id: 'a1', label: '👋 10 Warm Spanks + Deep Rear Entry', nsfw: 4, limits: ['impact'] },
        { id: 'a2', label: '🍑 Lubed Rim Massage & Finger / Plug', nsfw: 4, limits: ['anal', 'toys'] },
        { id: 'a3', label: '👅 Hot Rimming & Thigh Worship', nsfw: 4, limits: ['anal', 'oral'] },
        { id: 'a4', label: '⏳ 3-Stop Edging & Begging Protocol', nsfw: 4, limits: ['edging', 'domsub'] },
        { id: 'a5', label: '🍭 Deep Oral While Hands Are Pinned', nsfw: 4, limits: ['oral', 'bondage'] },
        { id: 'a6', label: '🍑 Slow Anal Doggie / Tailgate', nsfw: 5, limits: ['anal'] },
        { id: 'a7', label: '📳 Vibrator Through Crotchless Lace', nsfw: 4, limits: ['toys'] },
        { id: 'a8', label: '🧊 Ice-to-Hot-Mouth Nipple Torture', nsfw: 4, limits: ['temp', 'impact'] }
      ],
      twist: [
        { id: 't1', label: '🍽️ Bent Over the Kitchen Counter', nsfw: 4, limits: [] },
        { id: 't2', label: '🚗 Parked Car Backseat After Dark', nsfw: 4, limits: ['public'] },
        { id: 't3', label: '🌙 Darkened Balcony / Against Window Glass', nsfw: 4, limits: ['public'] },
        { id: 't4', label: '🪜 Halfway Up the Staircase', nsfw: 4, limits: [] },
        { id: 't5', label: '🚿 Steamed Glass Shower Wall', nsfw: 4, limits: ['temp'] },
        { id: 't6', label: '🧺 Over Washing Machine on Spin Cycle', nsfw: 4, limits: ['toys'] },
        { id: 't7', label: '🪞 Facing a Mirror (Heels Kept ON!)', nsfw: 4, limits: ['media'] },
        { id: 't8', label: '🍑 Wearing a Warmed Butt Plug Throughout', nsfw: 4, limits: ['anal', 'toys'] }
      ]
    },
    quizTrivia: [
      { id: 'qt_01', q: 'Why does exhaling slowly or bearing down gently make initial anal or plug entry dramatically easier?', opts: ['Lowers back pressure', 'Reflexively relaxes the involuntary internal anal sphincter', 'Cools silicone lube', 'Numbs nerves for 60s'], ans: 1, hint: 'Think involuntary sphincter clamp vs gentle outward release.', fact: 'Exhaling and gently pushing outward signals both anal sphincter rings to open smoothly.', hwChapter: 'Ch. 4: A Penetration Primer', bookId: '1WwpU80zPNPA0pQYv2-n8UnfqvSjWWS19', bookTitle: 'The Anal Sex Position Guide', page: 35, nsfw: 4, limits: ['anal'] },
      { id: 'qt_02', q: 'What anatomical & neurochemical boost happens when she wears high heels in a thrilling new location?', opts: ['Heels tilt the pelvis & engage glutes while novelty + risk flood dopamine', 'Heels relax the calves', 'New places lower heart rate', 'Lingerie blocks skin nerves'], ans: 0, hint: 'Posture arch + adrenaline excitation transfer!', fact: 'High heels arch the spine and pre-engage the pelvic floor while novelty/risk triggers excitation transfer.', hwChapter: 'Ch. 8: Public Sex & Fetishes', bookId: '165Vh6wObrpf9MIjllcu-908JzwjtrlYQ', bookTitle: 'The Ultimate Guide to Sexual Fantasy', page: 111, nsfw: 4, limits: [] },
      { id: 'qt_03', q: 'In rope bondage / Shibari, what is the golden "two-finger rule"?', opts: ['Max two knots', 'Only two limbs', 'Two fingers must slide snugly under wrist wraps to protect circulation & radial nerves', 'Untie within 2 minutes'], ans: 2, hint: 'Protects circulation and superficial wrist nerves.', fact: 'Sliding two fingers under wraps prevents constriction and radial-nerve numbness.', hwChapter: 'Safety & Single Column Tie', bookId: '1vtvubZdu7cOCbL301D-BnS0RaiJV1NT8', bookTitle: 'One Rope, Two Knots & Three Ties (Shibari)', page: 2, nsfw: 4, limits: ['bondage'] },
      { id: 'qt_04', q: 'Roughly how much of the clitoris is actually internal beneath the surface?', opts: ['About 20%', 'About 50%', 'Around 80–90%', 'None—purely external'], ans: 2, hint: 'Think of an iceberg—most erectile tissue wraps deep inside.', fact: 'Around 80–90% of clitoral erectile tissue sits internally, wrapping around the vaginal canal.', hwChapter: 'Anatomy of Deep Pleasure', bookId: '1Xap-w2pgmUSSKNxZl9dZACjZsHljeeJQ', bookTitle: "Oral Sex She'll Never Forget", page: 14, nsfw: 1, limits: [] }
    ],
    quizPartner: [
      { id: 'qp_01', q: 'Which kinky or slutty outfit kept ON her during sex is the biggest instant turn-on?', opts: ['Thigh-high stockings, garter belt & stiletto heels only', 'Super-short skirt hiked up with zero panties', 'Crotchless lace or sheer fishnet bodysuit fucked through', 'Choker collar, open-cup bra & heels on her knees'], nsfw: 4, limits: [] },
      { id: 'qp_02', q: 'Which challenging, non-bedroom location sounds most thrilling to christen together?', opts: ['Fogged-up parked car backseat after dark', 'Bent over the kitchen counter, desk, or spinning washer', 'Darkened balcony or pressed against a high window', 'Secluded forest trail or locked boutique fitting room'], nsfw: 4, limits: ['public'] },
      { id: 'qp_03', q: 'Which kinky boundary-push sounds HOTTEST to explore together?', opts: ['Wrists tied + blindfolded sensory & edging', 'Warm spanking + pinned-down rough passion', 'Slow lubed buttplay, rimming, or wearing a plug', 'Total Dom/Sub commands & asking permission to cum'], nsfw: 4, limits: ['bondage', 'impact', 'anal', 'domsub'] },
      { id: 'qp_04', q: 'When it comes to backdoor / buttplay sensations, what turns me on most?', opts: ['Rimming, warm glute massage & lubed thumb at climax', 'Wearing a warmed plug for double fullness during sex', 'Slow, deep anal penetration with patience & control', 'Prostate / strap-on role-reversal exploration'], nsfw: 4, limits: ['anal'] }
    ],
    wishIdeas: [
      { text: 'She wears thigh-high stockings, garter belt & stiletto heels—kept ON all the way through sex', nsfw: 4, limits: [] },
      { text: 'Midnight parked-car backseat quickie or darkened balcony/window thrill outside the bedroom', nsfw: 4, limits: ['public'] },
      { text: 'Warm-oil booty massage, rimming & wearing a butt plug through climax', nsfw: 4, limits: ['anal', 'oral', 'toys'] },
      { text: 'Tie my wrists & blindfold me for a 20-minute mystery sensory & edging session', nsfw: 4, limits: ['bondage', 'blindfold', 'edging'] }
    ],
    spicyTips: [
      { id: 'st_01', title: 'The Climax-Peak Lubed Thumb on the Rim', shortLabel: 'Pressing a warm lubed thumb against (or 1 knuckle into) their ass right at climax', tip: 'Right as your partner enters the final 15-second buildup to orgasm, press a warm lubed thumb in firm rhythmic pulses right against—or just inside—their anal rim.', why: 'Recruits the anal sphincter’s pudendal nerve ring right as pelvic contractions start.', bookId: '1glWtcCUjPDUFjOYhXoi4nrDBK0GkNlWU', bookTitle: 'Tickle My Tush', page: 84, nsfw: 4, limits: ['anal'] },
      { id: 'st_02', title: 'The "Keep the Heels & Stockings ON" Rule', shortLabel: 'Refusing to remove her heels/stockings (or sliding panties aside instead of off)', tip: 'Deliberately keep her stiletto heels and stockings/lingerie ON—merely pulling her panties taut to one side while hooking her heeled legs high over your shoulders.', why: 'Half-dressed erotic framing + ankle elevation engages pelvic-floor tension continuously.', bookId: '1w2ynGovscD8P-CkJLnMsCKKUvONJWVxg', bookTitle: 'Wild Sex Positions', page: 21, nsfw: 4, limits: [] },
      { id: 'st_03', title: 'Pre-Bedroom Counter / Wall Ambush', shortLabel: 'Intercepting your partner against a hallway wall, stairs, or kitchen counter before bed', tip: 'Intercept your partner before the bedroom—press them against a hallway wall, darkened window, or kitchen counter for 3 minutes of breathless standing play before ever touching the mattress.', why: 'Breaking spatial routine triggers novelty dopamine and instant urgency.', bookId: '13bNQgY-9aRTOhPLB8H_kRNW1Nua1wYCb', bookTitle: 'Sex Games Bible', page: 20, nsfw: 4, limits: [] },
      { id: 'st_04', title: 'The One-Hand Overhead Wrist-Pin', shortLabel: 'Gathering both wrists above their head in one firm hand mid-passion', tip: 'Smoothly slide your palms up their forearms, gather both wrists above their head pinned in one hand, and drop your mouth to their neck while slowing to deep strokes.', why: 'Instant effortless bondage without pausing for gear.', bookId: '1XFd8suedMPseEi4V1WhqGd_j2D5Y24wK', bookTitle: '50 Ways to Play: BDSM for Nice People', page: 21, nsfw: 4, limits: ['bondage', 'domsub'] }
    ],
    profile: {
      archetypes: [
        { id: 'sensual', icon: '🕯️', name: 'The Sensualist', tagline: 'Senses, warmth & unhurried touch', desc: 'You ignite fastest when all five senses are engaged—warm skin, music, slow massage, and zero rush.', tip: 'Try: Tarot Spark rituals & slow massage.' },
        { id: 'tease', icon: '⚡', name: 'The Electric Tease', tagline: 'Anticipation, eye contact & tension', desc: 'The space just before a touch is pure electricity—daytime hints, lingering glances, and delicious waiting.', tip: 'Try: Daytime Sealed Invitations & sensory play.' },
        { id: 'power', icon: '⛓', name: 'The Dynamic Player', tagline: 'Clear lead-and-follow polarity', desc: 'Unmistakable confidence—either leading every move or melting into total trust while your partner leads.', tip: 'Try: Asymmetric Secret Roles.' },
        { id: 'fantasy', icon: '🎭', name: 'The Voice & Story Lover', tagline: 'Dirty talk, scenarios & imagination', desc: 'Your strongest erogenous zone is your mind and ears—hearing desire spoken aloud and playful roles.', tip: 'Try: Dirty Talk Rehearsal lines.' },
        { id: 'explorer', icon: '🚀', name: 'The Wild Explorer', tagline: 'Novelty, new angles & spontaneity', desc: 'Curiosity and variety light you up—spinning a wheel, trying new positions, and playful surprises.', tip: 'Try: 3-Reel Jackpot & Blind Swipe.' }
      ],
      questions: [
        { id: 'ep_01', dim: 'sensual', text: 'Warm lighting, scent, and unhurried skin-on-skin touch multiply my arousal dramatically.' },
        { id: 'ep_02', dim: 'sensual', text: 'A slow 15-minute massage with zero rush to the finish is heaven to me.' },
        { id: 'ep_03', dim: 'sensual', text: 'Deep kisses, closeness, and feeling every breath matter more than acrobatics.' },
        { id: 'ep_04', dim: 'tease', text: 'Being teased almost where I want it—and having to wait—drives me wild.' },
        { id: 'ep_05', dim: 'tease', text: 'A secret hint hours before bedtime gets me thinking about tonight all day.' },
        { id: 'ep_06', dim: 'tease', text: 'Intense eye contact or closing my eyes so every touch is a surprise ramps up the heat.' },
        { id: 'ep_07', dim: 'power', text: 'I love when one of us clearly takes charge and sets the tempo for the night.' },
        { id: 'ep_08', dim: 'power', text: 'Either giving confident instructions or surrendering decisions completely turns me on.' },
        { id: 'ep_09', dim: 'power', text: 'Playful restraint, being held close, or asking permission adds delicious intensity.' },
        { id: 'ep_10', dim: 'fantasy', text: 'Hearing whispered praise, confessions, or dirty talk in my ear is an instant multiplier.' },
        { id: 'ep_11', dim: 'fantasy', text: 'Slipping into a playful scenario or secret role makes it fun to be bold.' },
        { id: 'ep_12', dim: 'fantasy', text: 'Talking about what feels good—or what we fantasize about—is deeply exciting.' },
        { id: 'ep_13', dim: 'explorer', text: 'Trying a brand-new position, room, or spontaneous dare immediately sparks excitement.' },
        { id: 'ep_14', dim: 'explorer', text: 'Letting chance (a wheel, card draw, or twist) pick something unexpected is hot.' },
        { id: 'ep_15', dim: 'explorer', text: 'Mixing up tempo, angles, and playful challenges keeps our chemistry electric.' }
      ]
    }
  };

  /* ---------- Persistent & Live State ---------- */
  let deck = FALLBACK_DECK, deckFullLoaded = false, deckLoading = false;
  let curGame = LS.get('lb_pgame', '8ball');
  if (!GAMES.some(g => g[0] === curGame)) curGame = '8ball';
  let modal = null; // null | 'pair' | 'consent'
  let rootEl = null;

  // Pairing state: { room, key, side: 'A'|'B', liveSync: true, pairedAt }
  let pair = LS.get('lb_play_pair', null);
  let peerOnline = false, peerLastSeen = 0, wsStatus = 'idle';

  // Consent state: own limits + partner limits (synced encrypted) + local partner2 fallback + hidden bad card IDs
  let myConsent = LS.get('lb_play_consent', { blocked: [], maxNsfw: 5 });
  let peerConsent = LS.get('lb_play_pconsent', null); // { blocked: [], maxNsfw: 5, at }
  let localP2Consent = LS.get('lb_play_p2consent', { enabled: false, blocked: [], maxNsfw: 5 });
  let consentTab = 'me'; // 'me' | 'p2'
  let cardVotes = LS.get('lb_play_votes', {}); // { [cardId]: 1 (like) | -1 (bad/never) | 2 (done) }
  let peerBadCards = new Set(LS.get('lb_play_pbad', []));

  // Game 1: 8-Ball state (dual-thumb min/max Spice range, default 3..5 for boundary-exploring heat)
  const savedG1Sp = LS.get('lb_play_g1spice', { min: 3, max: 5 });
  let g1 = {
    deckFilter: 'all',
    spiceMin: Math.max(1, Math.min(5, +(savedG1Sp.min || 3))),
    spiceMax: Math.max(1, Math.min(5, +(savedG1Sp.max || 5))),
    shaking: false,
    card: null
  };
  if (g1.spiceMin > g1.spiceMax) g1.spiceMin = g1.spiceMax;

  // Game 2: Tarot state
  let g2 = { cards: [null, null, null], flipped: [false, false, false], locked: [false, false, false] };

  // Game 3: Wheel & Animated 3-Reel Jackpot state (starts blank until lever is pulled)
  let g3 = {
    mode: 'wheel', angle: 0, spinning: false, slice: null, card: null,
    reels: [null, null, null], holds: [false, false, false],
    slotSpinning: false, leverPull: false, reelSpin: [false, false, false], reelStrips: [[], [], []]
  };
  let g3Timers = [];

  // Game 4: Blind Swipe state
  let g4 = LS.get('lb_play_swipe', {
    roundId: '', size: 15, cards: [], myVotes: {}, peerVotes: {}, passTurn: '', idx: 0
  });

  // Game 5 (#6): Secret Role & Dirty Talk state
  let g5 = LS.get('lb_play_role', {
    time: '21:30', spice: 5, active: null // { id, title, vibe, setting, dresscode, time, nsfw, myRole, myLines, starred:{}, seal, sealOpen, partnerUrl, bookId, bookTitle, page }
  });

  // Game 6: Mixed Sex Quiz + 3-Wish Raffle + Hints/Homework state
  let myWishes = LS.get('lb_play_wishes', ['', '', '']);
  let g6 = LS.get('lb_play_quiz', {
    roundId: '', size: 8, phase: 'setup', // 'setup' | 'play' | 'done'
    myReady: false, peerReady: false, peerWishesEnc: null,
    questions: [], idx: 0, hintsOpen: {},
    myAns: {}, peerAns: {}, // { [qid]: { ans } or { me, guess } }
    raffleWinner: '', raffleIdx: -1, raffleWish: '', raffling: false,
    localMode: false, p2Wishes: ['', '', ''], p2Turn: false
  });

  // Game 7: Erotic Profile state
  let g7 = LS.get('lb_play_prof', {
    idx: 0, answers: {}, peerScores: null, showQuestions: false
  });

  // Game 8: Undercover Spicy Tip, Post-Sex Guess & Keepers Playbook
  let keepers = LS.get('lb_play_keepers', []); // [{ id, title, tip, bookId, bookTitle, page, at }]
  let g8 = LS.get('lb_play_tip', {
    myMission: null,      // { roundId, tip, options: [{id, shortLabel}], sentGuess: false }
    incomingGuess: null,  // { roundId, tip, options: [{id, shortLabel}], pickedId: '', verdict: '' }
    localGuessOpen: false
  });

  /* ---------- Crypto & Compression Helpers (URL #hash + E2EE AES-256-GCM) ---------- */
  const enc = new TextEncoder(), dec = new TextDecoder();
  function toB64u(u8) {
    let s = '';
    for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function fromB64u(str) {
    const b64 = String(str).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
    const bin = atob(b64), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8;
  }
  function randId(bytes = 12) { const a = new Uint8Array(bytes); crypto.getRandomValues(a); return toB64u(a); }

  async function packHashObj(obj) {
    const raw = enc.encode(JSON.stringify(obj));
    if (typeof CompressionStream === 'function') {
      const cs = new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'));
      const buf = await new Response(cs).arrayBuffer();
      return 'z.' + toB64u(new Uint8Array(buf));
    }
    return 'j.' + toB64u(raw);
  }
  async function unpackHashObj(token) {
    if (!token) return null;
    if (token.startsWith('z.')) {
      const u8 = fromB64u(token.slice(2));
      const ds = new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return JSON.parse(await new Response(ds).text());
    }
    if (token.startsWith('j.')) return JSON.parse(dec.decode(fromB64u(token.slice(2))));
    return JSON.parse(dec.decode(fromB64u(token)));
  }

  let cryptoKeyCache = { raw: '', key: null, topicPrefix: '' };
  async function getPairCrypto() {
    if (!pair || !pair.key || !pair.room) return null;
    const sig = pair.room + ':' + pair.key;
    if (cryptoKeyCache.raw === sig && cryptoKeyCache.key) return cryptoKeyCache;
    const keyBytes = await crypto.subtle.digest('SHA-256', enc.encode('lb-aes-v1:' + pair.key));
    const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
    const hBuf = await crypto.subtle.digest('SHA-256', enc.encode('lb-play-v1:' + pair.room));
    const hex = [...new Uint8Array(hBuf)].slice(0, 12).map(b => b.toString(16).padStart(2, '0')).join('');
    cryptoKeyCache = { raw: sig, key, topicPrefix: 'lbp1/' + hex };
    return cryptoKeyCache;
  }

  async function encryptMsg(obj) {
    const c = await getPairCrypto();
    if (!c) return null;
    const iv = new Uint8Array(12);
    crypto.getRandomValues(iv);
    const pt = enc.encode(JSON.stringify(obj));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, c.key, pt));
    const out = new Uint8Array(12 + ct.length);
    out.set(iv, 0); out.set(ct, 12);
    return out;
  }
  async function decryptMsg(u8) {
    const c = await getPairCrypto();
    if (!c || !u8 || u8.length < 29) return null;
    try {
      const iv = u8.subarray(0, 12), ct = u8.subarray(12);
      const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, c.key, ct);
      return JSON.parse(dec.decode(pt));
    } catch { return null; }
  }

  /* ---------- Pure-JS ISO/IEC 18004 QR Code SVG Generator (Verified with zbarimg) ---------- */
  const QR_VER_L = [
    null,
    [19, 7, [[1, 19]], []],
    [34, 10, [[1, 34]], [6, 18]],
    [55, 15, [[1, 55]], [6, 22]],
    [80, 20, [[1, 80]], [6, 26]],
    [108, 26, [[1, 108]], [6, 30]],
    [136, 18, [[2, 68]], [6, 34]],
    [156, 20, [[2, 78]], [6, 22, 38]],
    [194, 24, [[2, 97]], [6, 24, 42]],
    [232, 30, [[2, 116]], [6, 26, 46]],
    [274, 18, [[2, 68], [2, 69]], [6, 28, 50]],
    [324, 20, [[4, 81]], [6, 30, 54]],
    [370, 24, [[2, 92], [2, 93]], [6, 32, 58]]
  ];
  const GF_EXP = new Uint8Array(512), GF_LOG = new Uint8Array(256);
  (() => {
    let x = 1;
    for (let i = 0; i < 255; i++) { GF_EXP[i] = x; GF_LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; }
    for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
  })();
  const gfMul = (a, b) => (a && b) ? GF_EXP[GF_LOG[a] + GF_LOG[b]] : 0;
  function rsRem(data, deg) {
    let gen = new Uint8Array([1]);
    for (let i = 0; i < deg; i++) {
      const nxt = new Uint8Array(gen.length + 1), root = GF_EXP[i];
      for (let j = 0; j < gen.length; j++) { nxt[j] ^= gen[j]; nxt[j + 1] ^= gfMul(gen[j], root); }
      gen = nxt;
    }
    const rem = new Uint8Array(deg);
    for (let i = 0; i < data.length; i++) {
      const f = data[i] ^ rem[0];
      rem.copyWithin(0, 1); rem[deg - 1] = 0;
      for (let j = 0; j < deg; j++) rem[j] ^= gfMul(gen[j + 1], f);
    }
    return rem;
  }
  function qrSvg(text) {
    try {
      const bytes = enc.encode(text);
      let ver = 1;
      while (ver <= 12 && (4 + (ver < 10 ? 8 : 16) + bytes.length * 8) > QR_VER_L[ver][0] * 8) ver++;
      if (ver > 12) return '<p class="small">Link too long for QR; use Share/Copy Link below.</p>';
      const [totalData, eccLen, groups, align] = QR_VER_L[ver];
      const bits = [], pushB = (v, n) => { for (let i = n - 1; i >= 0; i--) bits.push((v >>> i) & 1); };
      pushB(4, 4); pushB(bytes.length, ver < 10 ? 8 : 16);
      for (const b of bytes) pushB(b, 8);
      pushB(0, Math.min(4, totalData * 8 - bits.length));
      while (bits.length & 7) bits.push(0);
      const dcw = new Uint8Array(totalData);
      for (let i = 0; i < bits.length >>> 3; i++) {
        let v = 0; for (let b = 0; b < 8; b++) v = (v << 1) | bits[i * 8 + b]; dcw[i] = v;
      }
      for (let i = bits.length >>> 3, p = 0; i < totalData; i++, p ^= 1) dcw[i] = p ? 0x11 : 0xec;
      const dB = [], eB = []; let off = 0, maxD = 0;
      for (const [cnt, dL] of groups) for (let c = 0; c < cnt; c++) {
        const blk = dcw.slice(off, off + dL); off += dL;
        dB.push(blk); eB.push(rsRem(blk, eccLen)); if (dL > maxD) maxD = dL;
      }
      const cw = [];
      for (let i = 0; i < maxD; i++) for (const b of dB) if (i < b.length) cw.push(b[i]);
      for (let i = 0; i < eccLen; i++) for (const e of eB) cw.push(e[i]);
      const sz = ver * 4 + 17;
      const mat = Array.from({ length: sz }, () => new Uint8Array(sz));
      const fn = Array.from({ length: sz }, () => new Uint8Array(sz));
      const setF = (r, c, d) => { if (r >= 0 && c >= 0 && r < sz && c < sz) { mat[r][c] = d ? 1 : 0; fn[r][c] = 1; } };
      const fnd = (r0, c0) => {
        for (let dr = -1; dr <= 7; dr++) for (let dc = -1; dc <= 7; dc++) {
          const d = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6 && (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
          setF(r0 + dr, c0 + dc, d);
        }
      };
      fnd(0, 0); fnd(0, sz - 7); fnd(sz - 7, 0);
      for (let i = 8; i < sz - 8; i++) { setF(6, i, !(i & 1)); setF(i, 6, !(i & 1)); }
      for (const ar of align) for (const ac of align) {
        if ((ar === 6 && ac === 6) || (ar === 6 && ac === sz - 7) || (ar === sz - 7 && ac === 6)) continue;
        for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) setF(ar + dr, ac + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
      }
      for (let i = 0; i <= 8; i++) {
        if (i !== 6) { setF(8, i, 0); setF(i, 8, 0); }
        if (i < 8) { setF(8, sz - 1 - i, 0); setF(sz - 1 - i, 8, 0); }
      }
      setF(sz - 8, 8, 1);
      if (ver >= 7) {
        let rem = ver; for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
        const vb = (ver << 12) | rem;
        for (let i = 0; i < 18; i++) { const bit = (vb >>> i) & 1, a = sz - 11 + (i % 3), b = Math.floor(i / 3); setF(b, a, bit); setF(a, b, bit); }
      }
      let bi = 0, totB = cw.length * 8;
      for (let rt = sz - 1; rt >= 1; rt -= 2) {
        if (rt === 6) rt = 5;
        for (let v = 0; v < sz; v++) {
          const r = (((rt + 1) & 2) === 0) ? sz - 1 - v : v;
          for (let j = 0; j < 2; j++) {
            const c = rt - j; if (fn[r][c]) continue;
            let d = bi < totB ? ((cw[bi >>> 3] >>> (7 - (bi & 7))) & 1) : 0;
            if (bi < totB) bi++;
            if (((r + c) & 1) === 0) d ^= 1;
            mat[r][c] = d;
          }
        }
      }
      const fd = 0b01000; let fr = fd;
      for (let i = 0; i < 10; i++) fr = (fr << 1) ^ ((fr >>> 9) * 0x537);
      const fb = ((fd << 10) | fr) ^ 0x5412;
      for (let i = 0; i <= 5; i++) setF(8, i, (fb >>> (14 - i)) & 1);
      setF(8, 7, (fb >>> 8) & 1); setF(8, 8, (fb >>> 7) & 1); setF(7, 8, (fb >>> 6) & 1);
      for (let i = 9; i < 15; i++) setF(14 - i, 8, (fb >>> (14 - i)) & 1);
      for (let i = 0; i < 8; i++) setF(8, sz - 1 - i, (fb >>> i) & 1);
      for (let i = 8; i < 15; i++) setF(sz - 15 + i, 8, (fb >>> i) & 1);
      setF(sz - 8, 8, 1);

      let path = '';
      for (let r = 0; r < sz; r++) for (let c = 0; c < sz; c++) if (mat[r][c]) path += `M${c + 3},${r + 3}h1v1h-1z`;
      const dim = sz + 6;
      return `<svg class="qr-svg" viewBox="0 0 ${dim} ${dim}" xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges"><rect width="${dim}" height="${dim}" rx="3" fill="#ffffff"/><path d="${path}" fill="#111318"/></svg>`;
    } catch (e) {
      return `<p class="small">QR error: ${esc(e.message)}</p>`;
    }
  }

  /* ---------- E2EE Realtime Sync (MQTT 3.1.1 over WebSockets + BroadcastChannel) ---------- */
  const BROKERS = ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt'];
  let brokerIdx = 0, ws = null, pingT = null, reconnT = null, bc = null;
  const myClientId = 'lb' + randId(6).replace(/[^a-zA-Z0-9]/g, '');

  function encVarLen(x) {
    const out = [];
    do { let b = x & 0x7f; x >>>= 7; if (x > 0) b |= 0x80; out.push(b); } while (x > 0);
    return out;
  }
  function mqttStr(s) { const b = enc.encode(s); return [b.length >>> 8, b.length & 0xff, ...b]; }

  function setupBroadcast() {
    if (bc || typeof BroadcastChannel !== 'function') return;
    bc = new BroadcastChannel('lb-play-sync');
    bc.onmessage = async ev => {
      const d = ev.data;
      if (!d || !pair || d.room !== pair.room || d.from === myClientId) return;
      onSyncMsg(d.sub, d.msg);
    };
  }

  async function connectSync() {
    setupBroadcast();
    if (!pair || !pair.room || !pair.key) return;
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;
    const c = await getPairCrypto();
    if (!c) return;
    wsStatus = 'connecting';
    const url = BROKERS[brokerIdx % BROKERS.length];
    let sock;
    try { sock = new WebSocket(url, 'mqtt'); } catch { scheduleReconnect(); return; }
    sock.binaryType = 'arraybuffer';
    ws = sock;
    let rxBuf = new Uint8Array(0);

    sock.onopen = () => {
      const vh = [0, 4, 77, 81, 84, 84, 4, 2, 0, 45];
      const pl = mqttStr(myClientId);
      const pkt = new Uint8Array([0x10, ...encVarLen(vh.length + pl.length), ...vh, ...pl]);
      sock.send(pkt);
    };
    sock.onmessage = async ev => {
      const chunk = new Uint8Array(ev.data);
      const merged = new Uint8Array(rxBuf.length + chunk.length);
      merged.set(rxBuf, 0); merged.set(chunk, rxBuf.length);
      rxBuf = merged;

      while (rxBuf.length >= 2) {
        const type = rxBuf[0] >>> 4, flags = rxBuf[0] & 0x0f;
        let mult = 1, remLen = 0, idx = 1, b;
        do {
          if (idx >= rxBuf.length) return;
          b = rxBuf[idx++];
          remLen += (b & 0x7f) * mult;
          mult *= 128;
        } while (b & 0x80);
        if (rxBuf.length < idx + remLen) return;
        const body = rxBuf.slice(idx, idx + remLen);
        rxBuf = rxBuf.slice(idx + remLen);

        if (type === 2) { // CONNACK
          wsStatus = 'connected';
          const subs = mqttStr(c.topicPrefix + '/+');
          const subPkt = new Uint8Array([0x82, ...encVarLen(2 + subs.length + 1), 0, 1, ...subs, 0]);
          sock.send(subPkt);
          clearInterval(pingT);
          pingT = setInterval(() => { if (ws === sock && sock.readyState === 1) sock.send(new Uint8Array([0xc0, 0])); }, 25000);
          // Publish presence + own retained consent immediately
          sendSync('live', { t: 'hello', side: pair.side });
          publishMyConsent();
          if (!deckFullLoaded && (!window.LBApp || !window.LBApp.hasDrive())) sendSync('live', { t: 'need_deck' });
          rerenderIfPlay();
        } else if (type === 3) { // PUBLISH
          const tLen = (body[0] << 8) | body[1];
          const topic = dec.decode(body.subarray(2, 2 + tLen));
          const qos = (flags >>> 1) & 3;
          const pOff = 2 + tLen + (qos > 0 ? 2 : 0);
          const payload = body.subarray(pOff);
          const sub = topic.slice(c.topicPrefix.length + 1);
          const msg = await decryptMsg(payload);
          if (msg && msg._cid !== myClientId) onSyncMsg(sub, msg);
        }
      }
    };
    sock.onerror = () => {};
    sock.onclose = () => {
      if (ws === sock) { ws = null; wsStatus = 'offline'; clearInterval(pingT); scheduleReconnect(); rerenderIfPlay(); }
    };
  }

  function scheduleReconnect() {
    if (!pair) return;
    clearTimeout(reconnT);
    brokerIdx++;
    reconnT = setTimeout(() => connectSync(), 3500);
  }

  function disconnectSync() {
    clearTimeout(reconnT); clearInterval(pingT);
    if (ws) { try { ws.close(); } catch {} ws = null; }
    wsStatus = 'idle'; peerOnline = false;
  }

  async function sendSync(sub, obj, retain = false) {
    if (!pair) return;
    const msg = { ...obj, _cid: myClientId, _side: pair.side, _ts: Date.now() };
    if (bc) bc.postMessage({ room: pair.room, from: myClientId, sub, msg });
    if (!ws || ws.readyState !== WebSocket.OPEN) { connectSync(); return; }
    const c = await getPairCrypto();
    const ct = await encryptMsg(msg);
    if (!c || !ct) return;
    const tBytes = mqttStr(c.topicPrefix + '/' + sub);
    const hdr = 0x30 | (retain ? 0x01 : 0x00);
    const pkt = new Uint8Array([hdr, ...encVarLen(tBytes.length + ct.length), ...tBytes, ...ct]);
    try { ws.send(pkt); } catch {}
  }

  function publishMyConsent() {
    if (!pair) return;
    const sub = pair.side === 'B' ? 'consentB' : 'consentA';
    sendSync(sub, { t: 'consent', blocked: myConsent.blocked, maxNsfw: myConsent.maxNsfw, badCards: badCardIds() }, true);
  }

  // Chunked E2EE deck transfer so Partner B gets full illustrated deck without Google Drive login
  let deckRxChunks = [];
  async function shareDeckToPartner() {
    if (!deckFullLoaded || !pair) return;
    // Strip heavy images if total >180KB? No, 4 chunks of ~75KB works cleanly over MQTT!
    const lite = { ...deck, positions: deck.positions.map((p, i) => i < 24 ? p : { ...p, img: '' }) };
    const raw = JSON.stringify(lite);
    const CHUNK = 48000, total = Math.ceil(raw.length / CHUNK), id = randId(6);
    for (let i = 0; i < total; i++) {
      await sendSync('live', { t: 'deck_chunk', id, i, total, data: raw.slice(i * CHUNK, (i + 1) * CHUNK) });
    }
  }

  function onSyncMsg(sub, msg) {
    peerOnline = true; peerLastSeen = Date.now();
    if (msg.t === 'hello') {
      sendSync('live', { t: 'hello_ack', side: pair.side });
      publishMyConsent();
      if (g7.answers && Object.keys(g7.answers).length >= (deck.profile?.questions?.length || 15)) publishMyProfile();
      rerenderIfPlay();
      return;
    }
    if (msg.t === 'hello_ack') { rerenderIfPlay(); return; }
    if (msg.t === 'need_deck') { if (deckFullLoaded) shareDeckToPartner(); return; }
    if (msg.t === 'deck_chunk') {
      if (!deckRxChunks.id || deckRxChunks.id !== msg.id) deckRxChunks = { id: msg.id, parts: new Array(msg.total), got: 0 };
      if (!deckRxChunks.parts[msg.i]) { deckRxChunks.parts[msg.i] = msg.data; deckRxChunks.got++; }
      if (deckRxChunks.got === msg.total) {
        try {
          const parsed = JSON.parse(deckRxChunks.parts.join(''));
          deck = parsed; deckFullLoaded = true;
          caches.open('lb-data').then(c => c.put(new Request('./__pdeck/synced'), new Response(JSON.stringify(parsed)))).catch(() => {});
          toast('Synced full card deck from partner!');
          rerenderIfPlay();
        } catch {}
        deckRxChunks = [];
      }
      return;
    }
    if (msg.t === 'consent') {
      if ((pair.side === 'A' && sub === 'consentB') || (pair.side === 'B' && sub === 'consentA') || msg._side !== pair.side) {
        peerConsent = { blocked: msg.blocked || [], maxNsfw: msg.maxNsfw || 5, at: msg._ts };
        LS.set('lb_play_pconsent', peerConsent);
        if (Array.isArray(msg.badCards)) {
          peerBadCards = new Set(msg.badCards);
          LS.set('lb_play_pbad', [...peerBadCards]);
        }
        rerenderIfPlay();
      }
      return;
    }
    // Live 2-screen sync for Games 1, 2, 3
    if (pair.liveSync !== false) {
      if (msg.t === 'g1_draw' && msg.card) {
        g1.card = msg.card; g1.shaking = false;
        if (curGame === '8ball') rerenderIfPlay();
        return;
      }
      if (msg.t === 'g2_state') {
        g2 = { cards: msg.cards, flipped: msg.flipped, locked: msg.locked };
        if (curGame === 'tarot') rerenderIfPlay();
        return;
      }
      if (msg.t === 'g3_wheel') {
        g3.mode = 'wheel'; g3.angle = msg.angle; g3.slice = msg.slice; g3.card = msg.card; g3.spinning = false;
        if (curGame === 'wheel') rerenderIfPlay();
        return;
      }
      if (msg.t === 'g3_slots') {
        g3.mode = 'slots'; g3.reels = msg.reels; g3.holds = msg.holds; g3.slotSpinning = false;
        if (curGame === 'wheel') rerenderIfPlay();
        return;
      }
    }
    // Game 4: Blind Swipe sync
    if (msg.t === 'g4_round') {
      if (g4.roundId !== msg.roundId) {
        g4 = { roundId: msg.roundId, size: msg.cards.length, cards: msg.cards, myVotes: {}, peerVotes: msg.votes || {}, passTurn: '', idx: 0 };
        LS.set('lb_play_swipe', g4);
        toast('🔥 Partner started a Blind Swipe round!');
      } else if (msg.votes) {
        g4.peerVotes = msg.votes;
        LS.set('lb_play_swipe', g4);
      }
      rerenderIfPlay(); return;
    }
    if (msg.t === 'g4_votes' && msg.roundId === g4.roundId) {
      g4.peerVotes = msg.votes || {};
      LS.set('lb_play_swipe', g4);
      rerenderIfPlay(); return;
    }
    // Game 5 (#6): Secret Role invitation delivery
    if (msg.t === 'g5_invite' && msg.forSide === pair.side) {
      if (!g5.active || g5.active.id !== msg.inv.id) {
        g5.active = { ...msg.inv, starred: {} };
        LS.set('lb_play_role', g5);
        toast('💌 You received a Secret Role invitation!');
      }
      rerenderIfPlay(); return;
    }
    if (msg.t === 'g5_seal' && g5.active && g5.active.id === msg.id) {
      g5.active.sealOpen = true;
      LS.set('lb_play_role', g5);
      rerenderIfPlay(); return;
    }
    // Game 6: Mixed Sex Quiz + 3-Wish Raffle sync
    if (msg.t === 'g6_ready') {
      if (msg.roundId && g6.roundId !== msg.roundId && msg.questions) {
        g6.roundId = msg.roundId; g6.questions = msg.questions; g6.size = msg.questions.length;
        g6.myAns = {}; g6.peerAns = {}; g6.idx = 0; g6.raffleWinner = ''; g6.raffleIdx = -1; g6.raffleWish = '';
      }
      g6.peerReady = true; g6.peerWishes = msg.wishes || [];
      if (g6.myReady && g6.questions.length) g6.phase = 'play';
      LS.set('lb_play_quiz', g6);
      toast('🏆 Partner locked in 3 secret wishes for the Sex Quiz!');
      rerenderIfPlay(); return;
    }
    if (msg.t === 'g6_start' && msg.questions) {
      g6.roundId = msg.roundId; g6.questions = msg.questions; g6.size = msg.questions.length;
      g6.peerReady = true; if (msg.wishes) g6.peerWishes = msg.wishes;
      g6.myAns = {}; g6.peerAns = {}; g6.idx = 0; g6.raffleWinner = ''; g6.raffleIdx = -1; g6.raffleWish = '';
      if (g6.myReady) g6.phase = 'play';
      LS.set('lb_play_quiz', g6);
      rerenderIfPlay(); return;
    }
    if (msg.t === 'g6_ans' && msg.roundId === g6.roundId) {
      g6.peerAns = msg.ans || {};
      LS.set('lb_play_quiz', g6);
      rerenderIfPlay(); return;
    }
    if (msg.t === 'g6_raffle' && msg.roundId === g6.roundId) {
      g6.raffleWinner = msg.winner; g6.raffleIdx = msg.idx; g6.raffleWish = msg.wish; g6.raffling = false; g6.phase = 'done';
      LS.set('lb_play_quiz', g6);
      rerenderIfPlay(); return;
    }
    // Game 7: Erotic Profile comparison
    if (msg.t === 'g7_prof' && msg.scores) {
      g7.peerScores = msg.scores;
      LS.set('lb_play_prof', g7);
      rerenderIfPlay(); return;
    }
    // Game 8: Undercover Spicy Tip, Guess Afterward & Keepers sync
    if (msg.t === 'g8_deal_peer' && msg.forSide === pair.side && msg.mission) {
      g8.myMission = msg.mission; g8.localGuessOpen = false;
      LS.set('lb_play_tip', g8);
      toast('🕵️ You received your own Undercover Spicy Tip for tonight!');
      rerenderIfPlay(); return;
    }
    if (msg.t === 'g8_challenge' && msg.forSide === pair.side && msg.challenge) {
      g8.incomingGuess = { ...msg.challenge, pickedId: '', verdict: '' };
      LS.set('lb_play_tip', g8);
      toast('🕵️ Partner applied a Secret Spicy Tip! Can you guess which one?');
      rerenderIfPlay(); return;
    }
    if (msg.t === 'g8_keeper' && msg.item) {
      if (!keepers.some(k => k.id === msg.item.id)) {
        keepers.unshift(msg.item);
        LS.set('lb_play_keepers', keepers);
        toast('💎 Saved "' + msg.item.title + '" to Our Keepers Playbook!');
        rerenderIfPlay();
      }
    }
  }

  /* ---------- Mutual Consent & Hard-Limits Filtering ---------- */
  function badCardIds() { return Object.entries(cardVotes).filter(([, v]) => v === -1).map(([k]) => k); }

  function effectiveConsent() {
    const blocked = new Set(myConsent.blocked || []);
    let maxNsfw = myConsent.maxNsfw || 5;
    let bothActive = false;
    if (pair && peerConsent) {
      for (const b of (peerConsent.blocked || [])) blocked.add(b);
      maxNsfw = Math.min(maxNsfw, peerConsent.maxNsfw || 5);
      bothActive = true;
    } else if (localP2Consent.enabled) {
      for (const b of (localP2Consent.blocked || [])) blocked.add(b);
      maxNsfw = Math.min(maxNsfw, localP2Consent.maxNsfw || 5);
      bothActive = true;
    }
    return { blocked, maxNsfw, bothActive };
  }

  function cardAllowed(item, maxSpiceOverride = 0, minSpiceOverride = 1) {
    if (!item) return false;
    if (item.id && (cardVotes[item.id] === -1 || peerBadCards.has(item.id))) return false;
    const { blocked, maxNsfw } = effectiveConsent();
    const cap = maxSpiceOverride > 0 ? Math.min(maxNsfw, maxSpiceOverride) : maxNsfw;
    const floor = Math.max(1, Math.min(cap, minSpiceOverride || 1));
    const lv = item.nsfw || 1;
    if (lv > cap || lv < floor) return false;
    if (Array.isArray(item.limits)) {
      for (const l of item.limits) if (blocked.has(l)) return false;
    }
    return true;
  }

  function pickRandom(arr) { return arr.length ? arr[Math.floor(Math.random() * arr.length)] : null; }
  function pickSpicy(arr) {
    if (!arr.length) return null;
    let total = 0;
    const wts = arr.map(it => {
      const lv = it && it.nsfw ? it.nsfw : 2;
      const w = lv >= 4 ? 3 : (lv === 3 ? 2 : 1);
      total += w;
      return w;
    });
    let r = Math.random() * total;
    for (let i = 0; i < arr.length; i++) {
      r -= wts[i];
      if (r <= 0) return arr[i];
    }
    return arr[arr.length - 1];
  }
  function sampleN(arr, n) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [copy[i], copy[j]] = [copy[j], copy[i]]; }
    return copy.slice(0, n);
  }

  /* ---------- Deck Loading ---------- */
  async function ensureDeck() {
    if (deckFullLoaded || deckLoading) return;
    deckLoading = true;
    try {
      if (window.LBApp && window.LBApp.hasDrive()) {
        const d = await window.LBApp.loadPlayDecks(false);
        if (d && d.positions) { deck = d; deckFullLoaded = true; rerenderIfPlay(); return; }
      }
      if ('caches' in window) {
        const c = await caches.open('lb-data');
        const hit = await c.match(new Request('./__pdeck/synced'));
        if (hit) { deck = await hit.json(); deckFullLoaded = true; rerenderIfPlay(); return; }
      }
      if (pair) sendSync('live', { t: 'need_deck' });
    } catch {} finally { deckLoading = false; }
  }

  /* ---------- Incoming URL #hash Boot Handler (#pair=, #role=, #swipe=, #prof=, #tip=) ---------- */
  function checkBootHash() {
    const h = location.hash || '';
    return /^#(pair|role|swipe|prof|tip)=/.test(h);
  }

  function openPlayTab() {
    if (window.LBApp && window.LBApp.openPlay) window.LBApp.openPlay();
    else rerenderIfPlay();
  }

  async function consumeUrlHash() {
    const h = location.hash || '';
    if (!/^#(pair|role|swipe|prof|tip)=/.test(h)) return false;
    const eq = h.indexOf('='), kind = h.slice(1, eq), val = h.slice(eq + 1);
    history.replaceState(null, '', location.pathname + location.search);
    try {
      if (kind === 'pair') {
        const [room, key] = val.split('.');
        if (room && key) {
          disconnectSync();
          pair = { room, key, side: 'B', liveSync: true, pairedAt: Date.now() };
          LS.set('lb_play_pair', pair);
          modal = null;
          connectSync();
          toast('🟢 Linked with your partner! Boundaries & games now sync automatically.', 4500);
          openPlayTab();
          return true;
        }
      } else if (kind === 'role') {
        const obj = await unpackHashObj(val);
        if (obj && obj.title) {
          g5.active = { ...obj, starred: {} };
          LS.set('lb_play_role', g5);
          curGame = 'role'; LS.set('lb_pgame', 'role');
          toast('💌 Secret Role invitation opened!');
          openPlayTab();
          return true;
        }
      } else if (kind === 'swipe') {
        const obj = await unpackHashObj(val);
        if (obj && obj.cards) {
          if (obj.reply && g4.roundId === obj.roundId) {
            g4.peerVotes = obj.votes || {};
            toast('🔥 Partner swipe answers loaded — matches revealed!');
          } else {
            g4 = { roundId: obj.roundId, size: obj.cards.length, cards: obj.cards, myVotes: {}, peerVotes: obj.votes || {}, passTurn: '', idx: 0 };
            toast('🔥 Blind Swipe challenge opened — swipe your picks!');
          }
          LS.set('lb_play_swipe', g4);
          curGame = 'swipe'; LS.set('lb_pgame', 'swipe');
          openPlayTab();
          return true;
        }
      } else if (kind === 'prof') {
        const obj = await unpackHashObj(val);
        if (obj && obj.scores) {
          g7.peerScores = obj.scores;
          LS.set('lb_play_prof', g7);
          curGame = 'profile'; LS.set('lb_pgame', 'profile');
          toast('🧬 Partner’s Erotic Profile loaded for comparison!');
          openPlayTab();
          return true;
        }
      } else if (kind === 'tip') {
        const obj = await unpackHashObj(val);
        if (obj && obj.tip && obj.options) {
          g8.incomingGuess = { ...obj, pickedId: '', verdict: '' };
          LS.set('lb_play_tip', g8);
          curGame = 'tip'; LS.set('lb_pgame', 'tip');
          toast('🕵️ Guess which Secret Spicy Tip your partner just used!');
          openPlayTab();
          return true;
        }
      }
    } catch (e) {
      toast('Could not open shared link: ' + (e.message || e), 4000);
    }
    return false;
  }

  /* ---------- TTS Whisper Helper ---------- */
  function speakLine(txt) {
    if (!window.speechSynthesis) { toast('Speech synthesis not supported on this browser'); return; }
    window.speechSynthesis.cancel();
    const cleanTxt = String(txt).replace(/Partner [AB]:/g, '').trim();
    const u = new SpeechSynthesisUtterance(cleanTxt);
    const vs = window.speechSynthesis.getVoices();
    const saved = LS.get('lb_voice', '');
    const v = vs.find(x => x.name === saved && x.lang.startsWith('en')) ||
      vs.find(x => x.lang.startsWith('en') && /samantha|ava|allison|serena|siri|natural|premium|female/i.test(x.name)) ||
      vs.find(x => x.lang.startsWith('en'));
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'en-US';
    u.rate = 0.88; u.pitch = 0.96;
    window.speechSynthesis.speak(u);
  }

  /* ---------- Share / Email Helpers ---------- */
  function baseAppUrl() { return location.origin + location.pathname.replace(/index\.html$/, ''); }
  async function shareOrCopy(url, title, text) {
    if (navigator.share) {
      try { await navigator.share({ title, text, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(url); toast('Link copied to clipboard!'); }
    catch { prompt('Copy this link:', url); }
  }
  function mailtoInvite(subject, bodyText, url) {
    const full = bodyText + '\n\n' + url;
    location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(full)}`;
  }

  /* ---------- QR Camera Scanner (In-App for Home Screen PWA) ---------- */
  let scanStream = null, scanTimer = null;
  function stopQrScanner() {
    clearInterval(scanTimer); scanTimer = null;
    if (scanStream) { scanStream.getTracks().forEach(t => t.stop()); scanStream = null; }
  }
  async function startQrScanner() {
    const box = document.getElementById('qrScanBox');
    if (!box) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      toast('Camera access unavailable here—scan with the iPhone Camera app or paste the link.');
      return;
    }
    try {
      scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      box.hidden = false;
      const vid = box.querySelector('video');
      vid.srcObject = scanStream;
      await vid.play();
      if ('BarcodeDetector' in window) {
        const det = new window.BarcodeDetector({ formats: ['qr_code'] });
        scanTimer = setInterval(async () => {
          if (!vid.videoWidth) return;
          try {
            const codes = await det.detect(vid);
            if (codes && codes.length && codes[0].rawValue) {
              const raw = codes[0].rawValue;
              stopQrScanner();
              handlePastedPairLink(raw);
            }
          } catch {}
        }, 350);
      } else {
        box.querySelector('.scan-hint').textContent = 'Tip: On this iOS version, scan directly with the native iPhone Camera app, or tap "Paste Link" below.';
      }
    } catch (e) {
      toast('Camera permission denied. Use iPhone Camera or Paste Link.');
    }
  }

  function handlePastedPairLink(raw) {
    const m = /#(pair|role|swipe|prof|tip)=([A-Za-z0-9._-]+)/.exec(String(raw || '').trim());
    if (!m) { toast('No valid Luisterbieb link found.'); return; }
    location.hash = `#${m[1]}=${m[2]}`;
    consumeUrlHash();
  }

  /* ---------- Common Card Renderer ---------- */
  function nsfwTag(lv) {
    lv = Math.max(1, Math.min(5, +(lv || 2)));
    return `<span class="nsfw-pill nf${lv}">🌶 ${lv}/5</span>`;
  }
  function cardKindBadge(k) {
    const map = { position: '🤸‍♀️ Position', dare: '🎲 Dare', spark: '💆‍♀️ Foreplay', scenario: '🎭 Roleplay', line: '👄 Dirty Talk' };
    return `<span class="p-kbadge">${map[k] || '✨ Card'}</span>`;
  }
  function formatCardBody(c) {
    const txt = c.text || '';
    if (c.roleA && c.roleB && typeof c.roleA === 'string') {
      return `<div class="p-split"><div><b>Partner A</b><p>${esc(c.roleA)}</p></div><div><b>Partner B</b><p>${esc(c.roleB)}</p></div></div>`;
    }
    return `<p class="p-cardtxt">${esc(txt).replace(/\n/g, '<br>')}</p>`;
  }
  function cardHtml(c, extraBtns = '') {
    if (!c) return '';
    const v = cardVotes[c.id] || 0;
    const bookBtn = c.bookId ? `<button class="p-act" data-pbook="${esc(c.bookId)}|${c.page || 1}" type="button">📖 ${c.page ? 'Open p. ' + c.page : 'Open book'}</button>` : '';
    return `<div class="p-card">
      <div class="p-cardhdr">${cardKindBadge(c.kind)}${nsfwTag(c.nsfw)}</div>
      ${c.img ? `<div class="p-illust"><img src="${c.img}" alt="${esc(c.title || '')}"></div>` : ''}
      ${c.title ? `<h3 class="p-cardtitle">${esc(c.title)}</h3>` : ''}
      ${formatCardBody(c)}
      ${c.bookTitle ? `<div class="p-src">📚 ${esc(c.bookTitle)}${c.page ? ' · p. ' + c.page : ''}</div>` : ''}
      <div class="p-actions">
        ${bookBtn}
        <button class="p-act" data-pspeak="${esc(c.text || c.title || '')}" type="button">🔊 Whisper</button>
        ${extraBtns}
      </div>
      ${c.id ? `<div class="p-votes">
        <button class="donebtn ${v === 2 ? 'on' : ''}" data-pvote="${esc(c.id)}|2" type="button">✓ Done</button>
        <button class="likebtn ${v === 1 ? 'on' : ''}" data-pvote="${esc(c.id)}|1" type="button">${v === 1 ? '♥' : '♡'} Like</button>
        <button class="thumb ${v === -1 ? 'on' : ''}" data-pvote="${esc(c.id)}|-1" type="button">👎 Never show</button>
      </div>` : ''}
    </div>`;
  }

  /* ========================================================================
     GAME 1: 🔮 8-BALL ("Lucky Page / Shake")
     ======================================================================== */
  const SPICE_LBL = ['', 'Innocent', 'Sensual', 'Erotic', 'Kinky', 'Extreme'];
  function g1Bounds() {
    const { maxNsfw } = effectiveConsent();
    const hi = Math.max(1, Math.min(maxNsfw, g1.spiceMax || maxNsfw));
    const lo = Math.max(1, Math.min(hi, g1.spiceMin || 1));
    return { lo, hi, cap: maxNsfw };
  }
  function g1SpiceText(lo, hi, cap) {
    if (lo <= 1 && hi >= cap) return `1 – ${cap} ${SPICE_LBL[cap]} (All)`;
    if (lo === hi) return `🌶 ${lo} ${SPICE_LBL[lo]} only`;
    return `🌶 ${lo} ${SPICE_LBL[lo]} – ${hi} ${SPICE_LBL[hi]}`;
  }
  function g1Pool() {
    const { lo, hi } = g1Bounds();
    const pos = (deck.positions || []).filter(c => cardAllowed(c, hi, lo));
    const dar = (deck.dares || []).filter(c => cardAllowed(c, hi, lo));
    const spk = (deck.sparks || []).filter(c => cardAllowed(c, hi, lo));
    const lin = (deck.lines || []).filter(c => cardAllowed(c, hi, lo)).map(l => ({
      id: l.id, kind: 'line', title: 'Whisper This Tonight', text: '“' + l.text + '”', nsfw: l.nsfw, limits: l.limits, bookId: l.bookId, bookTitle: l.bookTitle, page: l.page
    }));
    const scn = (deck.scenarios || []).filter(c => cardAllowed(c, hi, lo)).map(s => ({
      id: s.id, kind: 'scenario', title: s.title, text: `${s.setting}${s.dresscode ? `\n\nDresscode: ${s.dresscode}` : ''}\n\nTwist: ${s.seal}`, nsfw: s.nsfw, limits: s.limits, bookId: s.bookId, bookTitle: s.bookTitle, page: s.page
    }));
    if (g1.deckFilter === 'position') return pos;
    if (g1.deckFilter === 'dare') return dar;
    if (g1.deckFilter === 'spark') return spk;
    if (g1.deckFilter === 'line') return lin;
    if (g1.deckFilter === 'scenario') return scn;
    return [...pos, ...dar, ...spk, ...lin, ...scn];
  }

  function syncG1SliderDOM(box) {
    if (!box) return;
    const { lo, hi, cap } = g1Bounds();
    const minEl = box.querySelector('.ds-min'), maxEl = box.querySelector('.ds-max');
    if (minEl) { minEl.value = lo; minEl.style.zIndex = lo >= 4 ? 5 : 3; }
    if (maxEl) maxEl.value = hi;
    const fill = box.querySelector('.ds-fill');
    if (fill) { fill.style.left = ((lo - 1) * 25) + '%'; fill.style.right = ((5 - hi) * 25) + '%'; }
    const val = box.querySelector('.ds-val');
    if (val) val.textContent = g1SpiceText(lo, hi, cap);
    box.querySelectorAll('.ds-ticks span').forEach(s => {
      const v = +s.dataset.dstick;
      s.classList.toggle('on', v >= lo && v <= hi);
    });
    const orbSm = document.querySelector('.orb small');
    if (orbSm) orbSm.textContent = `${g1Pool().length} consent-safe cards ready`;
  }

  function draw8Ball() {
    const pool = g1Pool();
    if (!pool.length) { toast('No cards match this Spice/Boundaries range—try widening the slider.'); return; }
    g1.shaking = true; rerenderIfPlay();
    if (navigator.vibrate) navigator.vibrate(40);
    setTimeout(() => {
      const picked = pickSpicy(pool.filter(x => !g1.card || x.id !== g1.card.id)) || pool[0];
      g1.card = picked; g1.shaking = false;
      if (pair && pair.liveSync !== false) sendSync('live', { t: 'g1_draw', card: picked });
      rerenderIfPlay();
    }, 420);
  }

  function render8Ball() {
    const { lo, hi, cap } = g1Bounds();
    const poolCount = g1Pool().length;
    const decks = [['all', '✨ All'], ['position', '🤸‍♀️ Positions'], ['dare', '🎲 Dares'], ['spark', '💆‍♀️ Foreplay'], ['scenario', '🎭 Roleplay'], ['line', '👄 Dirty Talk']];
    const ticks = [[1, '1 Soft'], [2, '2'], [3, '3'], [4, '4'], [5, '5 Extreme']];
    return `<div class="p-box">
      <div class="p-subchips">${decks.map(([k, l]) => `<button class="chip ${g1.deckFilter === k ? 'on' : ''}" data-g1deck="${k}" type="button">${l}</button>`).join('')}</div>
      <div class="ds-box" data-ds="g1">
        <div class="ds-hdr"><span class="ds-ttl">🌶 Spice range${cap < 5 ? ` (cap ≤${cap})` : ''}</span><span class="ds-val">${esc(g1SpiceText(lo, hi, cap))}</span></div>
        <div class="ds-wrap" data-dswrap="g1">
          <div class="ds-track"><div class="ds-fill" style="left:${(lo - 1) * 25}%;right:${(5 - hi) * 25}%"></div></div>
          <div class="ds-dots"><i></i><i></i><i></i><i></i><i></i></div>
          <input class="ds-in ds-min" data-dsrole="min" data-dsctx="g1" type="range" min="1" max="5" step="1" value="${lo}" aria-label="Minimum Spice" style="z-index:${lo >= 4 ? 5 : 3}">
          <input class="ds-in ds-max" data-dsrole="max" data-dsctx="g1" type="range" min="1" max="5" step="1" value="${hi}" aria-label="Maximum Spice" style="z-index:4">
        </div>
        <div class="ds-ticks">${ticks.map(([v, lbl]) => `<span class="${v >= lo && v <= hi ? 'on' : ''}" data-dstick="${v}" data-dsctx="g1" style="left:${(v - 1) * 25}%${v > cap ? ';opacity:.35' : ''}">${lbl}</span>`).join('')}</div>
      </div>
      <div class="orb-wrap">
        <button class="orb ${g1.shaking ? 'shake' : ''}" data-g1shake="1" type="button" aria-label="Shake 8-Ball">
          <span class="orb-ic">🔮</span>
          <b>${g1.card ? 'Tap to Shake Again' : 'Tap or Shake iPhone'}</b>
          <small>${poolCount} consent-safe cards ready</small>
        </button>
      </div>
      ${g1.card ? cardHtml(g1.card, `<button class="p-act acc" data-g1shake="1" type="button">🔄 Draw another</button>`) : ''}
    </div>`;
  }

  /* ========================================================================
     GAME 2: 🃏 EROTIC TAROT ("Tonight's 3-Card Spread")
     ======================================================================== */
  function dealTarot(redrawOnlyUnlocked = false) {
    const spkPool = (deck.sparks || []).filter(c => cardAllowed(c));
    const darePool = (deck.dares || []).filter(c => cardAllowed(c));
    const linePool = (deck.lines || []).filter(c => cardAllowed(c)).map(l => ({
      id: l.id, kind: 'line', title: 'Whispered Prompt', text: '“' + l.text + '”', nsfw: l.nsfw, limits: l.limits, bookId: l.bookId, bookTitle: l.bookTitle, page: l.page
    }));
    const posPool = (deck.positions || []).filter(c => cardAllowed(c));

    const c0 = (redrawOnlyUnlocked && g2.locked[0] && g2.cards[0]) ? g2.cards[0] : (pickSpicy(spkPool) || pickSpicy(darePool));
    const twistPool = [...darePool.filter(d => d.id !== (c0 && c0.id)), ...linePool];
    const c1 = (redrawOnlyUnlocked && g2.locked[1] && g2.cards[1]) ? g2.cards[1] : pickSpicy(twistPool);
    const climaxPool = posPool.length ? posPool : darePool;
    const c2 = (redrawOnlyUnlocked && g2.locked[2] && g2.cards[2]) ? g2.cards[2] : pickSpicy(climaxPool);

    g2.cards = [c0, c1, c2];
    g2.flipped = [
      redrawOnlyUnlocked && g2.locked[0] ? g2.flipped[0] : false,
      redrawOnlyUnlocked && g2.locked[1] ? g2.flipped[1] : false,
      redrawOnlyUnlocked && g2.locked[2] ? g2.flipped[2] : false
    ];
    if (!redrawOnlyUnlocked) g2.locked = [false, false, false];
    if (pair && pair.liveSync !== false) sendSync('live', { t: 'g2_state', ...g2 });
    rerenderIfPlay();
  }

  function renderTarot() {
    if (!g2.cards[0] && !g2.cards[1] && !g2.cards[2]) dealTarot(false);
    const slots = [
      ['I · THE SPARK', 'Foreplay & Atmosphere'],
      ['II · THE TWIST', 'Dynamic, Rule or Whisper'],
      ['III · THE CLIMAX', 'Main Position or Act']
    ];
    return `<div class="p-box">
      <div class="p-toolbar">
        <button class="p-btn acc" data-g2flipall="1" type="button">✨ Reveal All 3</button>
        <button class="p-btn" data-g2redraw="1" type="button">🔄 Redraw Unlocked</button>
        <button class="p-btn" data-g2new="1" type="button">🃏 Fresh Spread</button>
      </div>
      <div class="tarot-grid">
        ${slots.map(([roman, sub], i) => {
          const c = g2.cards[i], fl = g2.flipped[i], lk = g2.locked[i];
          if (!c) return '';
          return `<div class="tcard ${fl ? 'flipped' : ''}">
            <div class="tcard-top">
              <span><b>${roman}</b> · <small>${sub}</small></span>
              ${fl ? `<button class="tlock ${lk ? 'on' : ''}" data-g2lock="${i}" type="button">${lk ? '🔒 Locked' : '🔓 Lock'}</button>` : ''}
            </div>
            ${!fl ? `<button class="tcard-back" data-g2flip="${i}" type="button">
              <span class="t-orn">✦ 🃏 ✦</span>
              <b>Tap to Turn Over</b>
              <small>${roman}</small>
            </button>` : `<div class="tcard-front">
              ${cardHtml(c)}
            </div>`}
          </div>`;
        }).join('')}
      </div>
    </div>`;
  }

  /* ========================================================================
     GAME 3: 🎡 WHEEL OF SEDUCTION & 🎰 3-REEL JACKPOT
     ======================================================================== */
  function wheelSvg() {
    const n = WHEEL_SLICES.length, step = 360 / n;
    let paths = '';
    for (let i = 0; i < n; i++) {
      const a0 = (i * step - 90) * Math.PI / 180, a1 = ((i + 1) * step - 90) * Math.PI / 180;
      const x0 = 100 + 94 * Math.cos(a0), y0 = 100 + 94 * Math.sin(a0);
      const x1 = 100 + 94 * Math.cos(a1), y1 = 100 + 94 * Math.sin(a1);
      const mid = (i + 0.5) * step;
      const s = WHEEL_SLICES[i];
      paths += `<path d="M100,100 L${x0.toFixed(2)},${y0.toFixed(2)} A94,94 0 0,1 ${x1.toFixed(2)},${y1.toFixed(2)} Z" fill="${s.color}" stroke="#14161a" stroke-width="1.5"/>`;
      paths += `<g transform="rotate(${mid} 100 100)"><text x="100" y="32" text-anchor="middle" fill="#fff" font-size="14">${s.icon}</text><text x="100" y="45" text-anchor="middle" fill="#f3dce2" font-size="7.2" font-weight="600">${s.label}</text></g>`;
    }
    return `<div class="wheel-stage">
      <div class="wheel-ptr">▼</div>
      <div class="wheel-disc" id="wheelDisc" style="transform:rotate(${g3.angle}deg)">
        <svg viewBox="0 0 200 200">${paths}<circle cx="100" cy="100" r="18" fill="#14161a" stroke="#e0607e" stroke-width="2.5"/><text x="100" y="105" text-anchor="middle" font-size="13">🎲</text></svg>
      </div>
    </div>`;
  }

  function cardForSlice(key) {
    const { maxNsfw } = effectiveConsent();
    if (key === 'position') return pickSpicy((deck.positions || []).filter(c => cardAllowed(c)));
    if (key === 'dare') return pickSpicy((deck.dares || []).filter(c => cardAllowed(c)));
    if (key === 'spark' || key === 'tease') return pickSpicy((deck.sparks || []).filter(c => cardAllowed(c))) || pickSpicy((deck.dares || []).filter(c => cardAllowed(c)));
    if (key === 'line') {
      const l = pickSpicy((deck.lines || []).filter(c => cardAllowed(c)));
      return l ? { id: l.id, kind: 'line', title: 'Say This Right Now', text: '“' + l.text + '”', nsfw: l.nsfw, limits: l.limits, bookId: l.bookId, bookTitle: l.bookTitle, page: l.page } : null;
    }
    if (key === 'role') {
      const s = pickSpicy((deck.scenarios || []).filter(c => cardAllowed(c)));
      return s ? { id: s.id, kind: 'scenario', title: s.title, text: `${s.setting}${s.dresscode ? `\n\nDresscode: ${s.dresscode}` : ''}\n\nTonight’s Twist: ${s.seal}`, nsfw: s.nsfw, limits: s.limits, bookId: s.bookId, bookTitle: s.bookTitle, page: s.page } : null;
    }
    if (key === 'wild') {
      const hot = [...(deck.positions || []), ...(deck.dares || [])].filter(c => cardAllowed(c) && (c.nsfw || 2) >= Math.min(4, maxNsfw));
      return pickSpicy(hot) || pickSpicy((deck.dares || []).filter(c => cardAllowed(c)));
    }
    return { id: 'free_choice', kind: 'spark', title: '👑 Partner’s Free Choice!', text: 'The partner who didn’t spin gets 5 minutes of whatever kinky move, outfit, or position they command—within both of your Boundaries.', nsfw: 3, limits: [] };
  }

  function spinWheel() {
    if (g3.spinning) return;
    g3.spinning = true;
    const n = WHEEL_SLICES.length, step = 360 / n;
    const idx = Math.floor(Math.random() * n);
    const slice = WHEEL_SLICES[idx];
    const targetMod = (360 - (idx + 0.5) * step + 360) % 360;
    const curMod = ((g3.angle % 360) + 360) % 360;
    const extra = 1440 + ((targetMod - curMod + 360) % 360);
    g3.angle += extra;
    const picked = cardForSlice(slice.key);
    const disc = document.getElementById('wheelDisc');
    if (disc) disc.style.transform = `rotate(${g3.angle}deg)`;
    if (pair && pair.liveSync !== false) sendSync('live', { t: 'g3_wheel', angle: g3.angle, slice, card: picked });
    setTimeout(() => {
      g3.spinning = false; g3.slice = slice; g3.card = picked;
      if (navigator.vibrate) navigator.vibrate(50);
      rerenderIfPlay();
    }, 3400);
  }

  function spinSlots() {
    if (g3.slotSpinning) return;
    g3Timers.forEach(t => clearTimeout(t));
    g3Timers = [];
    const R = deck.reels || FALLBACK_DECK.reels;
    const pools = [
      (R.who || []).filter(x => cardAllowed(x)),
      (R.act || []).filter(x => cardAllowed(x)),
      (R.twist || []).filter(x => cardAllowed(x))
    ];
    if (g3.holds[0] && g3.holds[1] && g3.holds[2]) g3.holds = [false, false, false];
    const fallbacks = [{ label: '⛓ You as Strict Dominant', nsfw: 4 }, { label: '👋 10 Warm Spanks + Rear Entry', nsfw: 4 }, { label: '🍽️ Bent Over the Kitchen Counter', nsfw: 4 }];
    const targets = [0, 1, 2].map(i => (g3.holds[i] && g3.reels[i]) ? g3.reels[i] : (pickSpicy(pools[i]) || fallbacks[i]));
    const strips = [0, 1, 2].map(i => {
      const p = pools[i].length ? pools[i] : [targets[i]];
      return Array.from({ length: 8 }, (_, k) => (k === 7 ? targets[i] : p[Math.floor(Math.random() * p.length)]).label);
    });

    g3.slotSpinning = true;
    g3.leverPull = true;
    g3.reelStrips = strips;
    g3.reelSpin = [!g3.holds[0], !g3.holds[1], !g3.holds[2]];
    if (navigator.vibrate) navigator.vibrate(30);
    rerenderIfPlay();

    g3Timers.push(setTimeout(() => {
      g3.leverPull = false;
      const lv = document.querySelector('.slot-lever');
      if (lv) lv.classList.remove('pull');
    }, 340));

    const stopAt = [680, 1200, 1720];
    let lastStop = 0;
    [0, 1, 2].forEach(i => {
      if (!g3.reelSpin[i]) return;
      lastStop = Math.max(lastStop, stopAt[i]);
      g3Timers.push(setTimeout(() => {
        g3.reels[i] = targets[i];
        g3.reelSpin[i] = false;
        if (navigator.vibrate) navigator.vibrate(i === 2 ? [25, 35, 55] : 22);
        if (!g3.reelSpin[0] && !g3.reelSpin[1] && !g3.reelSpin[2]) {
          g3.slotSpinning = false;
          if (pair && pair.liveSync !== false) sendSync('live', { t: 'g3_slots', reels: g3.reels, holds: g3.holds });
        }
        rerenderIfPlay();
      }, stopAt[i]));
    });
    if (!lastStop) { g3.slotSpinning = false; rerenderIfPlay(); }
  }

  function renderWheel() {
    const tabs = `<div class="p-seg">
      <button class="${g3.mode === 'wheel' ? 'on' : ''}" data-g3mode="wheel" type="button">🎡 Spin Wheel</button>
      <button class="${g3.mode === 'slots' ? 'on' : ''}" data-g3mode="slots" type="button">🎰 3-Reel Jackpot</button>
    </div>`;
    if (g3.mode === 'slots') {
      const hdrs = ['1 · WHO / OUTFIT', '2 · WHAT / ACTION', '3 · WHERE / TWIST'];
      const hasPulled = !!(g3.reels[0] || g3.reels[1] || g3.reels[2]);
      return `<div class="p-box">${tabs}
        <div class="slot-cab">
          <div class="slot-machine">
            ${hdrs.map((h, i) => {
              const spinning = g3.reelSpin[i];
              const r = g3.reels[i], hd = g3.holds[i];
              const strip = g3.reelStrips[i] || [];
              let disp = `<span class="reel-idle">? · ? · ?</span>`;
              if (spinning) {
                disp = `<div class="reel-win"><div class="reel-strip">${strip.map(lbl => `<span>${esc(lbl)}</span>`).join('')}</div></div>`;
              } else if (r) {
                disp = `<b>${esc(r.label)}</b>`;
              }
              return `<div class="slot-row${!spinning && r ? ' landed' : ''}">
                <div class="slot-txt"><small>${h}</small>${disp}</div>
                ${r && !spinning ? `<button class="tlock ${hd ? 'on' : ''}" data-g3hold="${i}" type="button">${hd ? '🔒 Held' : '🔓 Hold'}</button>` : ''}
              </div>`;
            }).join('')}
          </div>
          <button class="slot-lever${g3.leverPull ? ' pull' : ''}" data-g3slotspin="1" type="button" aria-label="Pull Jackpot Lever">
            <div class="lever-track"><div class="lever-arm"></div><div class="lever-knob"></div></div>
            <span class="lever-lbl">Pull</span>
          </button>
        </div>
        <button class="p-bigbtn" data-g3slotspin="1" type="button" ${g3.slotSpinning ? 'disabled' : ''}>${g3.slotSpinning ? '🎰 Spinning Reels…' : (hasPulled ? '🎰 Pull Lever Again' : '🎰 Pull Jackpot Lever')}</button>
        ${!hasPulled && !g3.slotSpinning ? '<p class="small" style="text-align:center;margin:2px 0 0">Pull the lever to reveal tonight’s 3-reel combo!</p>' : ''}
      </div>`;
    }
    return `<div class="p-box">${tabs}
      ${wheelSvg()}
      <button class="p-bigbtn" data-g3spin="1" type="button">${g3.spinning ? 'Spinning…' : '🎡 Spin the Wheel'}</button>
      ${g3.slice && g3.card && !g3.spinning ? `<div class="p-landed">Landed on <b>${g3.slice.icon} ${esc(g3.slice.label)}</b></div>${cardHtml(g3.card)}` : ''}
    </div>`;
  }

  /* ========================================================================
     GAME 4: 🔥 BLIND SWIPE & SECRET MATCH
     ======================================================================== */
  function startSwipeRound(size, passMode = false) {
    const pool = [...(deck.positions || []), ...(deck.dares || []), ...(deck.sparks || [])]
      .filter(c => cardAllowed(c))
      .map(c => ({ id: c.id, kind: c.kind, title: c.title, text: c.text, nsfw: c.nsfw, bookId: c.bookId, bookTitle: c.bookTitle, page: c.page }));
    if (pool.length < 4) { toast('Too few cards allowed by current Boundaries.'); return; }
    const picked = sampleN(pool, Math.min(size, pool.length));
    g4 = { roundId: randId(8), size: picked.length, cards: picked, myVotes: {}, peerVotes: {}, passTurn: passMode ? 'A' : '', idx: 0, winner: null };
    LS.set('lb_play_swipe', g4);
    if (pair && !passMode) sendSync('swipe', { t: 'g4_round', roundId: g4.roundId, cards: picked, votes: {} }, true);
    rerenderIfPlay();
  }

  function voteSwipe(val) { // -1 No | 1 Maybe | 2 Yes
    const c = g4.cards[g4.idx];
    if (!c) return;
    if (g4.passTurn === 'B') g4.peerVotes[c.id] = val;
    else g4.myVotes[c.id] = val;
    g4.idx++;
    LS.set('lb_play_swipe', g4);
    if (pair && !g4.passTurn) sendSync('live', { t: 'g4_votes', roundId: g4.roundId, votes: g4.myVotes });
    rerenderIfPlay();
  }

  function swipeMatches() {
    const top = [], soft = [];
    for (const c of (g4.cards || [])) {
      const a = g4.myVotes[c.id] || 0, b = g4.peerVotes[c.id] || 0;
      if (a > 0 && b > 0) {
        if (a === 2 && b === 2) top.push(c);
        else soft.push(c);
      }
    }
    return { top, soft, all: [...top, ...soft] };
  }

  function renderSwipe() {
    const sizes = [[10, '10 Quick'], [15, '15 Evening'], [25, '25 Deep']];
    const hasRound = g4.cards && g4.cards.length > 0;
    const myCnt = Object.keys(g4.myVotes || {}).length;
    const peerCnt = Object.keys(g4.peerVotes || {}).length;
    const total = hasRound ? g4.cards.length : 0;

    if (!hasRound) {
      return `<div class="p-box">
        <div class="p-intro">
          <h3>🔥 Blind Swipe &amp; Secret Match</h3>
          <p class="small">Both swipe the same cards privately (<b>👎 No</b> · <b>🤔 Maybe</b> · <b>🔥 Yes!</b>). Only mutual <b>Yes/Maybe</b> matches are ever revealed—rejections stay 100% invisible.</p>
        </div>
        <div class="p-subchips">${sizes.map(([n, l]) => `<button class="chip ${(g4.size || 15) === n ? 'on' : ''}" data-g4size="${n}" type="button">${l}</button>`).join('')}</div>
        <button class="p-bigbtn" data-g4start="pair" type="button">${pair ? '🔥 Start Live 2-Phone Swipe' : '🔥 Start & Share Link to Partner'}</button>
        <button class="p-btn full" data-g4start="pass" type="button">🤝 Play on 1 Shared Phone (Pass &amp; Lock)</button>
      </div>`;
    }

    // Pass-and-play handoff lock screen between Partner A and Partner B
    if (g4.passTurn === 'LOCK') {
      return `<div class="p-box"><div class="p-intro">
        <h3>🔒 Partner 1 Answers Locked!</h3>
        <p class="small">Hand this phone to <b>Partner 2</b>. Partner 1’s answers are hidden until both finish.</p>
        <button class="p-bigbtn" data-g4passb="1" type="button">👉 I’m Partner 2 — Start My Swipes</button>
      </div></div>`;
    }

    const activeVotes = g4.passTurn === 'B' ? g4.peerVotes : g4.myVotes;
    const curIdx = g4.cards.findIndex(c => activeVotes[c.id] === undefined);

    if (curIdx >= 0) {
      g4.idx = curIdx;
      const c = g4.cards[curIdx];
      return `<div class="p-box">
        <div class="p-progbar">
          <span>${g4.passTurn === 'B' ? 'Partner 2' : 'Your'} card <b>${curIdx + 1} / ${total}</b></span>
          ${pair && !g4.passTurn ? `<span class="small">Partner: ${peerCnt}/${total}</span>` : ''}
          <button class="hdr-reset" data-g4reset="1" type="button">End</button>
        </div>
        <div class="swipe-card">
          <div class="p-cardhdr">${cardKindBadge(c.kind)}${nsfwTag(c.nsfw)}</div>
          <h3>${esc(c.title || 'Tonight’s Idea')}</h3>
          ${formatCardBody(c)}
        </div>
        <div class="swipe-btns">
          <button class="sw-no" data-g4vote="-1" type="button">👎<span>No</span></button>
          <button class="sw-mb" data-g4vote="1" type="button">🤔<span>Maybe</span></button>
          <button class="sw-yes" data-g4vote="2" type="button">🔥<span>Yes!</span></button>
        </div>
      </div>`;
    }

    if (g4.passTurn === 'A') { g4.passTurn = 'LOCK'; LS.set('lb_play_swipe', g4); return renderSwipe(); }

    const bothDone = myCnt >= total && peerCnt >= total;
    const { top, soft, all } = swipeMatches();

    return `<div class="p-box">
      <div class="p-intro">
        <h3>${bothDone ? `🔥 ${all.length} Mutual ${all.length === 1 ? 'Match' : 'Matches'}!` : '⏳ Waiting for Partner’s Swipes…'}</h3>
        <p class="small">${bothDone ? 'Cards where either of you picked No remain completely hidden.' : `You finished all ${total} cards (${peerCnt}/${total} received from partner).`}</p>
        ${!bothDone ? `<div class="p-toolbar">
          <button class="p-btn acc" data-g4share="0" type="button">📱 Share Swipe Link</button>
          <button class="p-btn" data-g4mail="0" type="button">✉️ Email Link</button>
        </div>` : (peerCnt > 0 && !pair && !g4.passTurn ? `<div class="p-toolbar">
          <button class="p-btn acc" data-g4share="1" type="button">📱 Send Match Link Back to Partner</button>
        </div>` : '')}
      </div>
      ${bothDone && all.length ? `
        <button class="p-bigbtn" data-g4pick="1" type="button">🎲 Pick 1 Random Winner for Tonight</button>
        ${g4.winner ? `<div class="p-landed">🏆 Tonight’s Winner:</div>${cardHtml(g4.winner)}` : ''}
        ${top.length ? `<h3>🔥 Top Matches (Both said YES! · ${top.length})</h3>${top.map(c => cardHtml(c)).join('')}` : ''}
        ${soft.length ? `<h3>✨ Soft Matches (Yes + Maybe · ${soft.length})</h3>${soft.map(c => cardHtml(c)).join('')}` : ''}
      ` : (bothDone ? `<p class="msg">No overlap in this batch—deal a fresh round!</p>` : '')}
      <button class="p-btn full" data-g4reset="1" type="button">🔄 Start New Swipe Round</button>
    </div>`;
  }

  /* ========================================================================
     GAME 5 (#6): 💌 SEALED INVITATION, SECRET ROLE & DIRTY TALK REHEARSAL
     ======================================================================== */
  function pickLinesForRole(tones, maxSpice, count = 5, excludeIds = new Set()) {
    const pool = (deck.lines || []).filter(l => cardAllowed(l, maxSpice) && !excludeIds.has(l.id));
    const toneSet = new Set(tones || ['teasing']);
    const scored = pool.map(l => ({ l, s: (l.tones || []).filter(t => toneSet.has(t)).length + Math.random() * 0.8 }))
      .sort((a, b) => b.s - a.s);
    const out = [];
    for (const ph of ['tease', 'whisper', 'during']) {
      const hit = scored.find(x => x.l.phase === ph && !out.includes(x.l));
      if (hit) out.push(hit.l);
    }
    for (const x of scored) {
      if (out.length >= count) break;
      if (!out.includes(x.l)) out.push(x.l);
    }
    return out;
  }

  async function dealSecretRole() {
    const pool = (deck.scenarios || []).filter(s => cardAllowed(s, g5.spice));
    if (!pool.length) { toast('No scenarios fit this Spice & Boundaries filter—try raising Spice.'); return; }
    const sc = pickSpicy(pool);
    const flipRoles = Math.random() < 0.5;
    const rMine = flipRoles ? sc.roleB : sc.roleA;
    const rPeer = flipRoles ? sc.roleA : sc.roleB;
    const myLines = pickLinesForRole(rMine.tones, g5.spice, 5);
    const usedIds = new Set(myLines.map(l => l.id));
    const peerLines = pickLinesForRole(rPeer.tones, g5.spice, 5, usedIds);
    const invId = randId(8);

    const shared = {
      id: invId, title: sc.title, vibe: sc.vibe, setting: sc.setting, dresscode: sc.dresscode,
      time: g5.time || '21:30', nsfw: sc.nsfw, seal: sc.seal, sealOpen: false,
      bookId: sc.bookId, bookTitle: sc.bookTitle, page: sc.page
    };
    const peerPayload = { ...shared, myRole: rPeer, myLines: peerLines };
    const hashTok = await packHashObj(peerPayload);
    const partnerUrl = `${baseAppUrl()}#role=${hashTok}`;

    // SENDER BLINDNESS: rPeer and peerLines are NEVER saved into g5.active for display!
    g5.active = { ...shared, myRole: rMine, myLines, starred: {}, partnerUrl };
    LS.set('lb_play_role', g5);

    if (pair) {
      const targetSide = pair.side === 'B' ? 'A' : 'B';
      sendSync('invite', { t: 'g5_invite', forSide: targetSide, inv: peerPayload }, true);
      toast('💌 Secret roles dealt! Your partner’s role was pushed to their phone.');
    } else {
      toast('💌 Secret invitation created! Send the Partner Link below.');
    }
    rerenderIfPlay();
  }

  function swapRehearsalLine(idx) {
    if (!g5.active || !g5.active.myLines) return;
    const cur = g5.active.myLines[idx];
    const have = new Set(g5.active.myLines.map(l => l.id));
    const tones = (g5.active.myRole && g5.active.myRole.tones) || ['teasing'];
    const pool = (deck.lines || []).filter(l => cardAllowed(l, g5.spice || 5) && !have.has(l.id) && (!cur || l.phase === cur.phase));
    const fallback = (deck.lines || []).filter(l => cardAllowed(l, g5.spice || 5) && !have.has(l.id));
    const cands = pool.length ? pool : fallback;
    if (!cands.length) { toast('No other matching phrases available.'); return; }
    const toneSet = new Set(tones);
    cands.sort((a, b) => (b.tones || []).filter(t => toneSet.has(t)).length - (a.tones || []).filter(t => toneSet.has(t)).length || (Math.random() - 0.5));
    g5.active.myLines[idx] = cands[0];
    LS.set('lb_play_role', g5);
    rerenderIfPlay();
  }

  function renderSecretRole() {
    const { maxNsfw } = effectiveConsent();
    const inv = g5.active;
    if (!inv) {
      return `<div class="p-box">
        <div class="p-intro">
          <h3>💌 Sealed Invitation &amp; Secret Role</h3>
          <p class="small">Each of you gets the <b>same evening time &amp; setting</b>—but a <b>completely secret role, hidden trigger, and personal Dirty Talk rehearsal room</b> on your own phone. You won’t even see what role or phrases your partner got!</p>
        </div>
        <div class="role-form">
          <label><span>Tonight’s Rendezvous Time</span><input id="g5TimeIn" type="time" value="${esc(g5.time || '21:30')}"></label>
          <label><span>Max Spice (≤🌶${maxNsfw})</span>
            <div class="p-subchips">${[1, 2, 3, 4, 5].filter(v => v <= maxNsfw).map(v => `<button class="chip ${(g5.spice || 3) === v ? 'on' : ''}" data-g5spice="${v}" type="button">🌶 ${v}</button>`).join('')}</div>
          </label>
        </div>
        <button class="p-bigbtn" data-g5deal="1" type="button">💌 Deal Secret Roles for Tonight</button>
      </div>`;
    }

    const phaseLbl = { tease: '✨ Warm-up / Tease', whisper: '🌬 Whisper in their ear', during: '🔥 In the heat of it' };
    const starredLines = (inv.myLines || []).filter(l => inv.starred && inv.starred[l.id]);

    return `<div class="p-box">
      <div class="inv-banner">
        <div class="p-cardhdr"><span class="p-kbadge">🕯️ Shared Invitation</span>${nsfwTag(inv.nsfw)}<span class="inv-time">🕘 ${esc(inv.time || 'Tonight')}</span></div>
        <h3>${esc(inv.title)}</h3>
        <p class="inv-vibe">${esc(inv.vibe || '')}</p>
        <p class="p-cardtxt"><b>Setting:</b> ${esc(inv.setting)}</p>
        ${inv.dresscode ? `<p class="small"><b>Dresscode / Prep:</b> ${esc(inv.dresscode)}</p>` : ''}
        ${inv.partnerUrl ? `<div class="inv-send">
          <small>${pair ? '🟢 Auto-pushed to linked partner phone (or forward backup link):' : 'Send your partner’s sealed role (blind to you!):'}</small>
          <div class="p-toolbar">
            <button class="p-btn acc" data-g5share="1" type="button">📱 Send Partner Link</button>
            <button class="p-btn" data-g5mail="1" type="button">✉️ Send by Email</button>
          </div>
        </div>` : ''}
      </div>

      <div class="role-secret">
        <div class="rs-tag">🎭 YOUR SECRET ROLE (Eyes Only!)</div>
        <h3>${esc(inv.myRole.title)}</h3>
        <p class="p-cardtxt">${esc(inv.myRole.persona)}</p>
        <div class="rs-goal">🎯 ${esc(inv.myRole.secretGoal)}</div>
      </div>

      <div class="dt-room">
        <div class="hdr"><h3>👄 Your Dirty Talk Rehearsal Room</h3><span class="small">Star 2–3 favorites</span></div>
        ${starredLines.length ? `<div class="dt-cheat"><b>⭐ Tonight’s Cheat Sheet:</b>${starredLines.map(l => `<p>“${esc(l.text)}”</p>`).join('')}</div>` : ''}
        ${(inv.myLines || []).map((l, idx) => {
          const st = !!(inv.starred && inv.starred[l.id]);
          return `<div class="dt-line ${st ? 'starred' : ''}">
            <div class="dt-top"><span>${phaseLbl[l.phase] || '👄 Phrase'}</span>${nsfwTag(l.nsfw)}</div>
            <p>“${esc(l.text)}”</p>
            <div class="dt-btns">
              <button class="p-act ${st ? 'acc' : ''}" data-g5star="${esc(l.id)}" type="button">${st ? '⭐ Picked' : '☆ Pick for tonight'}</button>
              <button class="p-act" data-g5swap="${idx}" type="button">🔄 Swap</button>
              <button class="p-act" data-pspeak="${esc(l.text)}" type="button">🔊 Hear</button>
            </div>
          </div>`;
        }).join('')}
      </div>

      <div class="seal-box ${inv.sealOpen ? 'open' : ''}">
        ${!inv.sealOpen ? `<button class="p-bigbtn" data-g5seal="1" type="button">🔒 Break Tonight’s Shared Finale Seal</button>
          <p class="small" style="text-align:center">Open together once your date night has started</p>` :
          `<div class="rs-tag">🔓 UNSEALED FINALE TWIST</div><p class="p-cardtxt">${esc(inv.seal)}</p>
          ${inv.bookId ? `<button class="p-act" data-pbook="${esc(inv.bookId)}|${inv.page || 1}" type="button">📖 Inspired by ${esc(inv.bookTitle || 'Book')} (p. ${inv.page || 1})</button>` : ''}`}
      </div>

      <button class="p-btn full" data-g5clear="1" type="button">🔄 New Secret Role Invitation</button>
    </div>`;
  }

  /* ========================================================================
     GAME 6: 🏆 SEX QUIZ (Mixed Know-Your-Partner + Sexology Trivia + 3-Wish Raffle!)
     ======================================================================== */
  function buildMixedQuizQuestions(total = 8) {
    const triv = sampleN((deck.quizTrivia || FALLBACK_DECK.quizTrivia).filter(q => cardAllowed(q)), Math.ceil(total / 2))
      .map(q => ({ ...q, kind: 'trivia' }));
    const part = sampleN((deck.quizPartner || FALLBACK_DECK.quizPartner).filter(q => cardAllowed(q)), Math.ceil(total / 2))
      .map(q => ({ ...q, kind: 'partner' }));
    const mixed = [];
    for (let i = 0; i < Math.max(triv.length, part.length); i++) {
      if (part[i]) mixed.push(part[i]);
      if (triv[i]) mixed.push(triv[i]);
    }
    return mixed.slice(0, total);
  }

  function lockWishesAndReady(localTwoPlayer = false) {
    const cleaned = myWishes.map(w => w.trim());
    if (cleaned.some(w => w.length < 3)) { toast('Fill in all 3 secret sexual wishes first (or tap an inspiration chip)!'); return; }
    LS.set('lb_play_wishes', cleaned);
    if (localTwoPlayer) {
      g6 = {
        roundId: randId(6), size: 8, phase: 'p2setup', myReady: true, peerReady: false,
        questions: buildMixedQuizQuestions(8), idx: 0, myAns: {}, peerAns: {},
        raffleWinner: '', raffleIdx: -1, raffleWish: '', raffling: false,
        localMode: true, p2Wishes: g6.p2Wishes || ['', '', ''], p2Turn: false
      };
      LS.set('lb_play_quiz', g6);
      rerenderIfPlay();
      return;
    }
    if (!g6.roundId || !g6.questions || !g6.questions.length || g6.phase === 'done') {
      g6.roundId = randId(6);
      g6.questions = buildMixedQuizQuestions(8);
      g6.myAns = {}; g6.peerAns = {}; g6.idx = 0;
      g6.raffleWinner = ''; g6.raffleIdx = -1; g6.raffleWish = '';
    }
    g6.localMode = false;
    g6.myReady = true;
    if (pair) {
      if (g6.peerReady) g6.phase = 'play';
      sendSync('quiz', { t: g6.peerReady ? 'g6_start' : 'g6_ready', roundId: g6.roundId, questions: g6.questions, wishes: cleaned }, true);
    } else {
      // Solo / unlinked preview mode or prompt to link
      toast('Tip: Link your partner via QR at the top so both phones compete live! Starting solo preview.');
      g6.peerReady = true;
      g6.peerWishes = ['Partner wish #1', 'Partner wish #2', 'Partner wish #3'];
      g6.phase = 'play';
    }
    LS.set('lb_play_quiz', g6);
    rerenderIfPlay();
  }

  function quizScores() {
    let myPts = 0, peerPts = 0;
    for (const q of (g6.questions || [])) {
      const ma = g6.myAns[q.id], pa = g6.peerAns[q.id];
      if (q.kind === 'trivia') {
        if (ma && ma.ans === q.ans) myPts++;
        if (pa && pa.ans === q.ans) peerPts++;
      } else {
        if (ma && pa && ma.guess !== undefined && pa.me !== undefined && ma.guess === pa.me) myPts++;
        if (pa && ma && pa.guess !== undefined && ma.me !== undefined && pa.guess === ma.me) peerPts++;
      }
    }
    return { myPts, peerPts };
  }

  function drawWinningWish(forceWinner) {
    const { myPts, peerPts } = quizScores();
    let winner = forceWinner || (myPts > peerPts ? 'me' : (peerPts > myPts ? 'peer' : (Math.random() < 0.5 ? 'me' : 'peer')));
    const pool = winner === 'me' ? myWishes.filter(Boolean) : ((g6.localMode ? g6.p2Wishes : g6.peerWishes) || []).filter(Boolean);
    if (!pool.length) { toast('No wishes found to draw!'); return; }
    g6.raffling = true; rerenderIfPlay();
    setTimeout(() => {
      const rIdx = Math.floor(Math.random() * pool.length);
      g6.raffling = false;
      g6.raffleWinner = winner;
      g6.raffleIdx = rIdx;
      g6.raffleWish = pool[rIdx];
      g6.phase = 'done';
      LS.set('lb_play_quiz', g6);
      if (pair && !g6.localMode) {
        const peerWinPerspective = winner === 'me' ? 'peer' : 'me';
        sendSync('live', { t: 'g6_raffle', roundId: g6.roundId, winner: peerWinPerspective, idx: rIdx, wish: pool[rIdx] });
      }
      if (navigator.vibrate) navigator.vibrate([40, 60, 90]);
      rerenderIfPlay();
    }, 900);
  }

  function renderQuiz() {
    const ideas = (deck.wishIdeas || FALLBACK_DECK.wishIdeas).filter(w => cardAllowed(w));

    // Step 1B: Local 1-phone Partner 2 wish entry
    if (g6.phase === 'p2setup') {
      return `<div class="p-box">
        <div class="p-intro">
          <h3>🔒 Partner 1 Wishes Sealed — Partner 2’s Turn!</h3>
          <p class="small">Enter <b>Partner 2’s 3 secret wishes</b>. Neither of your wishes will be shown unless you win &amp; that 1 wish is raffled!</p>
        </div>
        <div class="wish-inputs">
          ${[0, 1, 2].map(i => `<input class="p2wish-in" data-p2w="${i}" type="text" placeholder="Partner 2 Secret Wish #${i + 1}…" value="${esc(g6.p2Wishes[i] || '')}">`).join('')}
        </div>
        <div class="p-subchips">${ideas.slice(0, 6).map((w, i) => `<button class="chip" data-p2idea="${i}" type="button">+ ${esc(w.text.slice(0, 38))}…</button>`).join('')}</div>
        <button class="p-bigbtn" data-g6p2go="1" type="button">🏆 Start Mixed Sex Quiz!</button>
      </div>`;
    }

    // Step 1: Setup 3 Secret Wishes
    if (g6.phase === 'setup' || !g6.questions || !g6.questions.length) {
      return `<div class="p-box">
        <div class="p-intro">
          <h3>🏆 Mixed Sex Quiz &amp; 3-Wish Bucketlist</h3>
          <p class="small">Write <b>3 secret sexual wishes</b> first. Then battle through a mix of <b>“Know Your Partner”</b> &amp; <b>Sexology Trivia</b> questions. Whoever scores highest gets <b>1 of their 3 wishes randomly raffled</b> for tonight!</p>
        </div>
        <div class="wish-inputs">
          ${[0, 1, 2].map(i => `<input class="wish-in" data-myw="${i}" type="text" placeholder="🎁 My Secret Wish #${i + 1}…" value="${esc(myWishes[i] || '')}">`).join('')}
        </div>
        <div class="small" style="margin:6px 2px 4px">✨ Tap an idea to fill an empty wish slot:</div>
        <div class="p-subchips">${ideas.slice(0, 8).map((w, i) => `<button class="chip" data-myidea="${i}" type="button">+ ${esc(w.text.slice(0, 40))}…</button>`).join('')}</div>
        ${g6.myReady && pair && !g6.peerReady ? `<div class="p-landed">⏳ Your 3 wishes are locked! Waiting for your partner to lock theirs…</div>` : ''}
        <button class="p-bigbtn" data-g6ready="pair" type="button">${pair ? '🔒 Lock My 3 Wishes & Ready Up (2 Phones)' : '🔒 Lock My 3 Wishes & Start'}</button>
        <button class="p-btn full" data-g6ready="local" type="button">🤝 Play on 1 Shared Phone (2 Players)</button>
      </div>`;
    }

    const qs = g6.questions;
    const { myPts, peerPts } = quizScores();
    const isP2Local = g6.localMode && g6.p2Turn;
    const activeAnsMap = isP2Local ? g6.peerAns : g6.myAns;
    const curQIdx = qs.findIndex(q => {
      const a = activeAnsMap[q.id];
      if (!a) return true;
      return q.kind === 'trivia' ? a.ans === undefined : (a.me === undefined || a.guess === undefined);
    });

    if (curQIdx >= 0 && g6.phase !== 'done') {
      const q = qs[curQIdx];
      const curA = activeAnsMap[q.id] || {};
      const whoLbl = g6.localMode ? (isP2Local ? 'Partner 2’s Turn' : 'Partner 1’s Turn') : 'Your Phone';
      const hintShown = !!(g6.hintsOpen && g6.hintsOpen[q.id]);
      return `<div class="p-box">
        <div class="p-progbar">
          <span><b>${whoLbl}</b> · Q ${curQIdx + 1}/${qs.length}</span>
          <span>🏆 <b>${myPts}</b> – <b>${peerPts}</b></span>
          <button class="hdr-reset" data-g6reset="1" type="button">Reset</button>
        </div>
        <div class="quiz-card">
          <div class="p-cardhdr"><span class="p-kbadge">${q.kind === 'trivia' ? '🎓 Sexology Trivia' : '💞 Know Your Partner'}</span>${nsfwTag(q.nsfw || 1)}</div>
          <h3>${esc(q.q)}</h3>
          ${q.kind === 'trivia' && q.hint ? (hintShown ? `<div class="q-hint">💡 <b>Book Hint:</b> ${esc(q.hint)}${q.bookTitle ? ` <i>(${esc(q.bookTitle)})</i>` : ''}</div>` :
            `<button class="p-act" data-g6hint="${esc(q.id)}" type="button" style="margin-bottom:8px">💡 Show a Hint from the Books</button>`) : ''}
          ${q.kind === 'trivia' ? `
            <div class="q-opts">
              ${q.opts.map((o, oi) => `<button class="q-opt" data-g6triv="${esc(q.id)}|${oi}" type="button">${esc(o)}</button>`).join('')}
            </div>
          ` : `
            <div class="q-step">${curA.me === undefined ? '1️⃣ First: pick <b>YOUR OWN</b> honest answer:' : '2️⃣ Now: guess what <b>YOUR PARTNER</b> picked!'}</div>
            <div class="q-opts">
              ${q.opts.map((o, oi) => `<button class="q-opt ${curA.me === oi ? 'mine' : ''}" data-g6part="${esc(q.id)}|${oi}" type="button">${curA.me === oi ? '✓ My pick: ' : ''}${esc(o)}</button>`).join('')}
            </div>
          `}
        </div>
      </div>`;
    }

    // In local 1-phone mode, switch from Partner 1 to Partner 2 once Partner 1 finishes all questions
    if (g6.localMode && !g6.p2Turn) {
      const p2Rem = qs.some(q => { const a = g6.peerAns[q.id]; return !a || (q.kind === 'trivia' ? a.ans === undefined : a.guess === undefined); });
      if (p2Rem) {
        return `<div class="p-box"><div class="p-intro">
          <h3>🔒 Partner 1 Finished All ${qs.length} Questions!</h3>
          <p class="small">Pass the phone to <b>Partner 2</b> to answer &amp; guess.</p>
          <button class="p-bigbtn" data-g6p2turn="1" type="button">👉 Start Partner 2’s Quiz Turn</button>
        </div></div>`;
      }
    }

    const peerDoneCount = qs.filter(q => {
      const a = g6.peerAns[q.id];
      return a && (q.kind === 'trivia' ? a.ans !== undefined : a.guess !== undefined);
    }).length;
    const allDone = !pair || g6.localMode || peerDoneCount >= qs.length;

    const p1Lbl = g6.localMode ? 'Partner 1' : 'You';
    const p2Lbl = g6.localMode ? 'Partner 2' : 'Partner';

    // Compile personalized Homework for any missed Trivia questions (with direct Book + Chapter/Page links!)
    const missedHomework = allDone ? qs.filter(q => {
      if (q.kind !== 'trivia') return false;
      const ma = g6.myAns[q.id] || {}, pa = g6.peerAns[q.id] || {};
      const myMiss = ma.ans !== undefined && ma.ans !== q.ans;
      const peerMiss = g6.localMode && pa.ans !== undefined && pa.ans !== q.ans;
      return myMiss || peerMiss;
    }) : [];

    return `<div class="p-box">
      <div class="quiz-scorebox">
        <h3>${!allDone ? `⏳ Waiting for Partner (${peerDoneCount}/${qs.length})…` :
          (myPts > peerPts ? `🏆 ${p1Lbl} Won (${myPts} – ${peerPts})!` :
           peerPts > myPts ? `🏆 ${p2Lbl} Won (${peerPts} – ${myPts})!` :
           `⚡ It’s a Tie (${myPts} – ${peerPts})!`)}</h3>
        ${allDone && !g6.raffleWish ? `
          <p class="small">${myPts === peerPts ? 'Tied score! Tap below for a sudden-death raffle between the winner’s 3 secret wishes:' : 'Time to draw 1 random wish out of the winner’s 3 secret bucketlist wishes!'}</p>
          <div class="wish-envelopes ${g6.raffling ? 'spin' : ''}">
            <span>🎁 Wish #1</span><span>🎁 Wish #2</span><span>🎁 Wish #3</span>
          </div>
          <button class="p-bigbtn" data-g6raffle="1" type="button">${g6.raffling ? '🎰 Drawing Winning Wish…' : '🎰 Raffle 1 Secret Wish for Tonight!'}</button>
        ` : ''}
        ${g6.raffleWish ? `
          <div class="raffle-win">
            <div class="rs-tag">🎉 TONIGHT’S RAFFLED BUCKETLIST PRIZE (${g6.raffleWinner === 'me' ? p1Lbl : p2Lbl} · Wish #${g6.raffleIdx + 1})</div>
            <h3>“${esc(g6.raffleWish)}”</h3>
            <small>The other wishes stay sealed for next time!</small>
          </div>
        ` : ''}
      </div>

      ${allDone && missedHomework.length ? `<div class="hw-box">
        <div class="rs-tag">📚 PERSONAL HOMEWORK (Brush Up On What You Missed!)</div>
        ${missedHomework.map(q => `<div class="hw-item">
          <b>${esc(q.hwChapter || q.q)}</b>
          <p class="small">${esc(q.fact || '')}</p>
          ${q.bookId ? `<button class="p-act acc" data-pbook="${esc(q.bookId)}|${q.page || 1}" type="button">📖 Study in ${esc(q.bookTitle || 'Book')} (p. ${q.page || 1})</button>` : ''}
        </div>`).join('')}
      </div>` : ''}

      ${allDone ? `<details class="quiz-rev"><summary>Review All Answers, Facts &amp; Book Chapters</summary>
        ${qs.map(q => {
          const ma = g6.myAns[q.id] || {}, pa = g6.peerAns[q.id] || {};
          if (q.kind === 'trivia') {
            return `<div class="qrev-item"><b>🎓 ${esc(q.q)}</b><p class="small">✓ Answer: <b>${esc(q.opts[q.ans])}</b><br>${esc(q.fact || '')}</p>` +
              (q.bookId ? `<button class="p-act" data-pbook="${esc(q.bookId)}|${q.page || 1}" type="button">📖 ${esc(q.hwChapter || q.bookTitle)} · p. ${q.page || 1}</button>` : '') + `</div>`;
          }
          return `<div class="qrev-item"><b>💞 ${esc(q.q)}</b><p class="small">${p1Lbl} picked: <b>${esc(q.opts[ma.me] || '—')}</b> (${p2Lbl} guessed: ${esc(q.opts[pa.guess] || '—')})<br>${p2Lbl} picked: <b>${esc(q.opts[pa.me] || '—')}</b> (${p1Lbl} guessed: ${esc(q.opts[ma.guess] || '—')})</p></div>`;
        }).join('')}
      </details>` : ''}

      <button class="p-btn full" data-g6reset="1" type="button">🔄 New Sex Quiz &amp; Edit Wishes</button>
    </div>`;
  }

  /* ========================================================================
     GAME 7: 🧬 EROTIC PROFILE (Archetype & Chemistry Discovery — No Winner)
     ======================================================================== */
  function computeProfileScores() {
    const P = deck.profile || FALLBACK_DECK.profile;
    const sums = {}, cnts = {};
    for (const a of P.archetypes) { sums[a.id] = 0; cnts[a.id] = 0; }
    for (const q of P.questions) {
      const v = g7.answers[q.id];
      if (v) { sums[q.dim] = (sums[q.dim] || 0) + v; cnts[q.dim] = (cnts[q.dim] || 0) + 1; }
    }
    const pcts = {};
    for (const a of P.archetypes) {
      pcts[a.id] = cnts[a.id] ? Math.round(((sums[a.id] / cnts[a.id] - 1) / 4) * 100) : 0;
    }
    return pcts;
  }

  function publishMyProfile() {
    const sc = computeProfileScores();
    if (pair) sendSync('prof', { t: 'g7_prof', scores: sc }, true);
  }

  function renderProfile() {
    const P = deck.profile || FALLBACK_DECK.profile;
    const qs = P.questions || [];
    const answeredCount = qs.filter(q => g7.answers[q.id] !== undefined).length;
    const finished = answeredCount >= qs.length && !g7.showQuestions;

    if (!finished) {
      const idx = Math.min(qs.length - 1, Math.max(0, g7.idx || 0));
      const q = qs[idx];
      const cur = g7.answers[q.id] || 0;
      const labels = ['Not me', 'A little', 'Sometimes', 'Very much', '100% me!'];
      return `<div class="p-box">
        <div class="p-intro">
          <h3>🧬 Erotic Archetype Profile</h3>
          <p class="small">No points or winners—discover your personal pleasure blueprint across 5 dimensions and compare your chemistry overlap with your partner.</p>
        </div>
        <div class="p-progbar">
          <span>Statement <b>${idx + 1} / ${qs.length}</b></span>
          ${idx > 0 ? `<button class="hdr-reset" data-g7prev="1" type="button">‹ Previous</button>` : ''}
        </div>
        <div class="quiz-card">
          <h3>“${esc(q.text)}”</h3>
          <div class="prof-scale">
            ${[1, 2, 3, 4, 5].map(v => `<button class="ps-btn ${cur === v ? 'on' : ''}" data-g7ans="${esc(q.id)}|${v}" type="button"><b>${v}</b><span>${labels[v - 1]}</span></button>`).join('')}
          </div>
        </div>
      </div>`;
    }

    const myScores = computeProfileScores();
    const sorted = P.archetypes.slice().sort((a, b) => (myScores[b.id] || 0) - (myScores[a.id] || 0));
    const top1 = sorted[0], top2 = sorted[1];
    const peer = g7.peerScores;
    let sharedTop = null;
    if (peer) {
      sharedTop = P.archetypes.slice().sort((a, b) => ((myScores[b.id] || 0) + (peer[b.id] || 0)) - ((myScores[a.id] || 0) + (peer[a.id] || 0)))[0];
    }

    return `<div class="p-box">
      <div class="role-secret">
        <div class="rs-tag">🧬 YOUR PRIMARY ARCHETYPE</div>
        <h3>${top1.icon} ${esc(top1.name)} <span class="small">(${myScores[top1.id]}%)</span></h3>
        <p class="inv-vibe">${esc(top1.tagline)} · Secondary: ${top2.icon} ${esc(top2.name)} (${myScores[top2.id]}%)</p>
        <p class="p-cardtxt">${esc(top1.desc)}</p>
        <div class="rs-goal">💡 ${esc(top1.tip)}</div>
      </div>

      <div class="prof-bars">
        <div class="hdr"><h3>5-Dimension Blueprint</h3>${peer ? '<span class="small"><b style="color:#e0607e">■ You</b> · <b style="color:#f5c04a">■ Partner</b></span>' : ''}</div>
        ${P.archetypes.map(a => {
          const mv = myScores[a.id] || 0, pv = peer ? (peer[a.id] || 0) : null;
          return `<div class="pbar-row">
            <div class="pbar-lbl"><span>${a.icon} ${esc(a.name)}</span><span><b>${mv}%</b>${pv !== null ? ` / <i style="color:#f5c04a;font-style:normal">${pv}%</i>` : ''}</span></div>
            <div class="pbar-track"><div class="pbar-me" style="width:${mv}%"></div></div>
            ${pv !== null ? `<div class="pbar-track peer"><div class="pbar-peer" style="width:${pv}%"></div></div>` : ''}
          </div>`;
        }).join('')}
      </div>

      ${sharedTop ? `<div class="inv-banner">
        <div class="rs-tag">🔥 STRONGEST SHARED SPARK</div>
        <h3>${sharedTop.icon} ${esc(sharedTop.name)}</h3>
        <p class="small">${esc(sharedTop.tip)}</p>
      </div>` : `<div class="p-toolbar">
        <button class="p-btn acc" data-g7share="1" type="button">${pair ? '🔄 Sync Comparison to Partner' : '📱 Share Profile Link to Compare'}</button>
      </div>`}

      <button class="p-btn full" data-g7retake="1" type="button">🔄 Retake Profile Test</button>
    </div>`;
  }

  /* ========================================================================
     GAME 8: 🕵️ SPICY TIP (Undercover Move, Guess Afterward & Keeper Playbook)
     ======================================================================== */
  function buildTipMission(excludeId = '') {
    const allTips = (deck.spicyTips || FALLBACK_DECK.spicyTips).filter(t => cardAllowed(t));
    const cands = allTips.filter(t => t.id !== excludeId);
    const chosen = pickRandom(cands.length ? cands : allTips);
    if (!chosen) return null;
    const decoys = sampleN((deck.spicyTips || FALLBACK_DECK.spicyTips).filter(t => t.id !== chosen.id), 3);
    const options = sampleN([chosen, ...decoys].map(t => ({ id: t.id, shortLabel: t.shortLabel || t.title })), 4);
    return { roundId: randId(6), tip: chosen, options, sentGuess: false };
  }

  function dealSpicyTip(bothPhones = false) {
    const mine = buildTipMission(g8.myMission && g8.myMission.tip ? g8.myMission.tip.id : '');
    if (!mine) { toast('No spicy tips match your current Boundaries.'); return; }
    g8.myMission = mine;
    g8.localGuessOpen = false;
    if (bothPhones && pair) {
      const theirs = buildTipMission(mine.tip.id);
      if (theirs) {
        const targetSide = pair.side === 'B' ? 'A' : 'B';
        sendSync('tip', { t: 'g8_deal_peer', forSide: targetSide, mission: theirs }, true);
        toast('🕵️ Both phones received a different Undercover Spicy Tip!');
      }
    }
    LS.set('lb_play_tip', g8);
    rerenderIfPlay();
  }

  function renderGuessBlock(ch, isLocalHandoff = false) {
    const picked = ch.pickedId;
    const right = picked && picked === ch.tip.id;
    const isKeeper = keepers.some(k => k.id === ch.tip.id);
    return `<div class="role-secret" style="margin-top:10px">
      <div class="rs-tag">🕵️ AFTERWARD: GUESS THE SECRET SPICY TIP!</div>
      <h3>Which secret technique did ${isLocalHandoff ? 'your partner' : 'your partner'} apply during sex?</h3>
      <div class="q-opts">
        ${(ch.options || []).map(o => {
          let cls = '';
          if (picked) {
            if (o.id === ch.tip.id) cls = 'right';
            else if (o.id === picked) cls = 'wrong';
          }
          return `<button class="q-opt ${cls}" data-g8pick="${isLocalHandoff ? 'L' : 'P'}|${esc(o.id)}" ${picked ? 'disabled' : ''} type="button">${picked && o.id === ch.tip.id ? '✓ ' : ''}${esc(o.shortLabel)}</button>`;
        }).join('')}
      </div>
      ${picked ? `
        <div class="raffle-win" style="margin-top:10px">
          <div class="rs-tag">${right ? '🎉 SPOT ON! YOU FELT IT!' : '😮 FOOLED YOU! THE SECRET MOVE WAS:'}</div>
          <h3>${esc(ch.tip.title)}</h3>
          <p class="p-cardtxt">${esc(ch.tip.tip)}</p>
          <p class="small">💡 ${esc(ch.tip.why || '')}</p>
          ${ch.tip.bookId ? `<button class="p-act" data-pbook="${esc(ch.tip.bookId)}|${ch.tip.page || 1}" type="button">📖 ${esc(ch.tip.bookTitle)} · p. ${ch.tip.page || 1}</button>` : ''}
          <div class="fp-sec" style="margin-top:10px">Is it a Keeper (Blijvertje)?</div>
          <div class="p-toolbar">
            <button class="p-btn ${isKeeper ? 'acc' : 'acc'}" data-g8verdict="${isLocalHandoff ? 'L' : 'P'}|keeper" type="button">${isKeeper ? '💎 Saved in Keepers!' : '💎 Keeper! (Save)'}</button>
            <button class="p-btn" data-g8verdict="${isLocalHandoff ? 'L' : 'P'}|once" type="button">🙂 Nice for variation</button>
            <button class="p-btn" data-g8verdict="${isLocalHandoff ? 'L' : 'P'}|nope" type="button">👎 Not for us</button>
          </div>
        </div>
      ` : ''}
    </div>`;
  }

  function renderSpicyTip() {
    const m = g8.myMission;
    const inc = g8.incomingGuess;

    const keepersHtml = keepers.length ? `<div class="hw-box" style="margin-top:14px">
      <div class="rs-tag">💎 OUR KEEPERS PLAYBOOK (${keepers.length})</div>
      ${keepers.map((k, idx) => `<div class="hw-item">
        <div style="display:flex;justify-content:space-between;align-items:baseline;gap:6px">
          <b>💎 ${esc(k.title)}</b>
          <button class="hdr-reset" data-g8delkeep="${idx}" type="button">✕</button>
        </div>
        <p class="small">${esc(k.tip)}</p>
        ${k.bookId ? `<button class="p-act" data-pbook="${esc(k.bookId)}|${k.page || 1}" type="button">📖 ${esc(k.bookTitle)} · p. ${k.page || 1}</button>` : ''}
      </div>`).join('')}
    </div>` : '';

    if (g8.localGuessOpen && m) {
      return `<div class="p-box">
        ${renderGuessBlock(g8.localGuessState, true)}
        <button class="p-btn full" data-g8back="1" type="button">‹ Back / New Secret Tip</button>
        ${keepersHtml}
      </div>`;
    }

    return `<div class="p-box">
      ${inc ? renderGuessBlock(inc, false) : ''}

      ${!m ? `<div class="p-intro">
        <h3>🕵️ Undercover Spicy Tip</h3>
        <p class="small">Before sex, draw a <b>secret bedroom move</b> from your Sexology &amp; Technique books and apply it without saying a word. Afterward, your partner guesses which of 4 moves it was—and you decide together if it’s a <b>💎 Keeper</b>!</p>
        <button class="p-bigbtn" data-g8deal="me" type="button">🤫 Draw My Secret Spicy Tip</button>
        ${pair ? `<button class="p-btn full" data-g8deal="both" type="button">🕵️‍♂️🕵️‍♀️ Deal a Different Secret Tip to BOTH Phones!</button>` : ''}
      </div>` : `
        <div class="role-secret">
          <div class="p-cardhdr"><span class="rs-tag" style="margin:0">🤫 YOUR UNDERCOVER MISSION (Before/During Sex)</span>${nsfwTag(m.tip.nsfw)}</div>
          <h3>${esc(m.tip.title)}</h3>
          <p class="p-cardtxt">${esc(m.tip.tip)}</p>
          <div class="rs-goal">💡 Why it works: ${esc(m.tip.why || '')}</div>
          <div class="p-actions" style="margin-top:10px">
            ${m.tip.bookId ? `<button class="p-act" data-pbook="${esc(m.tip.bookId)}|${m.tip.page || 1}" type="button">📖 Study p. ${m.tip.page || 1} in ${esc(m.tip.bookTitle)}</button>` : ''}
            <button class="p-act" data-g8deal="me" type="button">🔄 Swap tip</button>
          </div>
        </div>

        <div class="inv-banner" style="margin-top:10px">
          <b>🛏️ Afterward: Time for Your Partner to Guess!</b>
          <p class="small">Send a 4-option multiple-choice card (your real move + 3 decoys) to see if they noticed—and vote if it’s a Keeper:</p>
          ${pair ? `<button class="p-bigbtn" data-g8send="pair" type="button">${m.sentGuess ? '✓ Sent to Partner’s Phone (Tap to Re-send)' : '📲 Push 4-Choice Guess to Partner’s Phone'}</button>` : ''}
          <div class="p-toolbar">
            <button class="p-btn ${!pair ? 'acc' : ''}" data-g8send="local" type="button">🤝 Hand This Phone Over to Guess</button>
            <button class="p-btn" data-g8send="share" type="button">📱 Share Guess Link</button>
          </div>
        </div>
        <button class="p-btn full" data-g8clear="1" type="button">Clear Mission</button>
      `}

      ${keepersHtml}
    </div>`;
  }

  /* ========================================================================
     MODALS: 📷 QR AUTO-LINK & 🛡️ MY BOUNDARIES (CONSENT)
     ======================================================================== */
  function ensurePairCreated() {
    if (!pair) {
      pair = { room: randId(12), key: randId(32), side: 'A', liveSync: true, pairedAt: Date.now() };
      LS.set('lb_play_pair', pair);
      connectSync();
    }
    return pair;
  }

  function renderPairModal() {
    const p = ensurePairCreated();
    const pairUrl = `${baseAppUrl()}#pair=${p.room}.${p.key}`;
    const onlineTxt = peerOnline ? '🟢 Partner Online Live!' : (wsStatus === 'connected' ? '🟣 Ready — waiting for partner to scan or open Play' : '🟡 Connecting encrypted relay…');
    return `<div class="p-modal-back">
      <div class="p-modal">
        <div class="pm-hdr"><h3>📷 Link Partner Phone (QR)</h3><button class="icon" data-pclose="1" type="button">✕</button></div>
        <p class="small">${onlineTxt}</p>
        <div class="qr-wrap">${qrSvg(pairUrl)}</div>
        <p class="small" style="text-align:center;margin:6px 0 10px">Scan once with your partner’s <b>iPhone Camera</b> (or in-app scanner) to link both phones with 256-bit end-to-end encryption. No Google login needed on the 2nd phone!</p>
        <div class="p-toolbar">
          <button class="p-btn acc" data-pairshare="1" type="button">📱 Share / Copy Link</button>
          <button class="p-btn" data-pairscan="1" type="button">📷 Scan Partner QR</button>
          <button class="p-btn" data-pairpaste="1" type="button">📋 Paste Link</button>
        </div>
        <div id="qrScanBox" class="qr-scanbox" hidden>
          <video playsinline muted></video>
          <p class="small scan-hint">Point camera at your partner’s QR code…</p>
        </div>
        <label class="p-chk"><input id="pairLiveChk" type="checkbox" ${p.liveSync !== false ? 'checked' : ''}> Live 2-screen animations (Wheel, Tarot &amp; 8-Ball move together)</label>
        <div class="pm-foot">
          <button class="hdr-reset" data-pairreset="1" type="button">Unlink / Generate New QR</button>
          <button class="fp-done" data-pclose="1" type="button">Done</button>
        </div>
      </div>
    </div>`;
  }

  function renderConsentModal() {
    const tgt = consentTab === 'p2' ? localP2Consent : myConsent;
    const blockedSet = new Set(tgt.blocked || []);
    const eff = effectiveConsent();
    const badCnt = badCardIds().length;

    return `<div class="p-modal-back">
      <div class="p-modal">
        <div class="pm-hdr"><h3>🛡️ My Boundaries &amp; Consent</h3><button class="icon" data-pclose="1" type="button">✕</button></div>
        <p class="small">Tap anything you <b>do NOT want</b> (<b style="color:#ff6b81">🚫 Hard No</b>). When linked via QR, both lists merge privately: <b>1× No = excluded from all 8 games</b> without showing who blocked what.</p>
        ${!pair ? `<div class="p-seg" style="margin:8px 0">
          <button class="${consentTab === 'me' ? 'on' : ''}" data-ctab="me" type="button">My Phone</button>
          <button class="${consentTab === 'p2' ? 'on' : ''}" data-ctab="p2" type="button">Partner 2 (1-Phone${localP2Consent.enabled ? ' ✓' : ''})</button>
        </div>` : `<div class="consent-status">🤝 ${peerConsent ? 'Both phones’ boundaries merged & active' : 'Your boundaries active (partner syncs automatically once linked)'} · Effective Max: <b>🌶 ${eff.maxNsfw}/5</b></div>`}
        ${!pair && consentTab === 'p2' ? `<label class="p-chk"><input id="p2EnableChk" type="checkbox" ${localP2Consent.enabled ? 'checked' : ''}> Enable Partner 2 boundaries on this shared phone</label>` : ''}
        <div class="fp-sec">Maximum Spice Ceiling</div>
        <div class="spice-grid5">
          ${[1, 2, 3, 4, 5].map(v => `<button class="chip ${(tgt.maxNsfw || 5) === v ? 'on' : ''}" data-cmax="${v}" type="button">🌶 ${v}</button>`).join('')}
        </div>
        <div class="fp-sec">Topics — Tap to Block (🚫 Hard No)</div>
        <div class="consent-grid">
          ${LIMITS.map(([k, ic, lbl]) => {
            const isNo = blockedSet.has(k);
            return `<button class="c-chip ${isNo ? 'no' : ''}" data-climit="${k}" type="button"><span>${ic} ${esc(lbl)}</span><b>${isNo ? '🚫 No' : '✓ OK'}</b></button>`;
          }).join('')}
        </div>
        <div class="pm-foot">
          ${badCnt ? `<button class="hdr-reset" data-cresetbad="1" type="button">Restore ${badCnt} hidden (👎) cards</button>` : '<span></span>'}
          <button class="fp-done" data-pclose="1" type="button">Save &amp; Apply</button>
        </div>
      </div>
    </div>`;
  }

  let mPick = { style: '', tempo: '' };
  function renderMusicModal() {
    const ms = (window.LBApp && window.LBApp.musicSummary) ? window.LBApp.musicSummary() : { total: 0, styles: [], tempos: [], countFor: () => 0, now: null };
    const matchCnt = ms.countFor(mPick.style, mPick.tempo);
    return `<div class="p-modal-back">
      <div class="p-modal">
        <div class="pm-hdr"><h3>🎵 Bedroom Music Mixer</h3><button class="icon" data-pclose="1" type="button">✕</button></div>
        <p class="small">Set sensual background music while you play — music keeps streaming seamlessly across all 8 games.</p>
        ${ms.now ? `<div class="consent-status" style="display:flex;flex-direction:column;gap:7px">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
            <div style="min-width:0"><b style="display:block;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${ms.now.paused ? '⏸' : '🎵'} ${esc(ms.now.title)}</b>
            <span class="small">${esc([ms.now.style, ms.now.tempo, ms.now.bpm ? ms.now.bpm + ' BPM' : ''].filter(Boolean).join(' · '))}</span></div>
            <div style="display:flex;gap:4px;flex:none">
              <button class="p-act" data-pmbad="1" type="button" aria-label="Never play again" title="Never play again">👎</button>
              <button class="p-act" data-pmprev="1" type="button" aria-label="Previous">⏮</button>
              <button class="p-act" data-pmtoggle="1" type="button" aria-label="Play / Pause">${ms.now.paused ? '▶︎' : '❚❚'}</button>
              <button class="p-act" data-pmnext="1" type="button" aria-label="Next">⏭</button>
              <button class="p-act ${ms.now.liked ? 'acc' : ''}" data-pmlike="1" type="button" aria-label="Hear more often" title="Hear more often">${ms.now.liked ? '♥' : '♡'}</button>
            </div>
          </div>
          <div class="pl-tempo-btns">
            <button class="${ms.now.nextTempo === -1 ? 'on' : ''}" data-pmsteer="-1" type="button">🐢 Slower next</button>
            <button class="${!ms.now.nextTempo ? 'on' : ''}" data-pmsteer="0" type="button">${ms.now.queuedNext ? `→ ${ms.now.queuedNext.bpm} BPM ✕` : '♩ Normal'}</button>
            <button class="${ms.now.nextTempo === 1 ? 'on' : ''}" data-pmsteer="1" type="button">💃 Faster next</button>
          </div>
        </div>` : ''}
        <div class="fp-sec">1-Tap Instant Moods</div>
        <div class="consent-grid">
          <button class="c-chip" data-pmpreset="R&B & Soul|Slow" type="button"><span>🎹 Slow R&amp;B Burn</span><b>&lt;85</b></button>
          <button class="c-chip" data-pmpreset="Jazz & Lounge|Slow" type="button"><span>🎷 Foreplay Jazz</span><b>&lt;85</b></button>
          <button class="c-chip" data-pmpreset="Ambient & Tantric|Slow" type="button"><span>🌌 Tantric Slow</span><b>&lt;85</b></button>
          <button class="c-chip" data-pmpreset="Jazz & Lounge|Mid-tempo" type="button"><span>🥂 Lounge Groove</span><b>85+</b></button>
        </div>
        <div class="fp-sec">Custom Style</div>
        <div class="fp-grid">
          <button class="ftog ${!mPick.style ? 'on' : ''}" data-pmstyle="" type="button">✨ All (${ms.total})</button>
          ${ms.styles.map(s => `<button class="ftog ${mPick.style === s.name ? 'on' : ''}" data-pmstyle="${esc(s.name)}" type="button">${s.icon} ${esc(s.name)} <span class="cnt">${s.count}</span></button>`).join('')}
        </div>
        <div class="fp-sec">Custom Tempo (BPM)</div>
        <div class="fp-grid">
          <button class="ftog ${!mPick.tempo ? 'on' : ''}" data-pmtempo="" type="button">♩ Any</button>
          ${ms.tempos.map(t => `<button class="ftog ${mPick.tempo === t.key ? 'on' : ''}" data-pmtempo="${t.key}" type="button">${t.label} <span class="cnt">${t.count}</span></button>`).join('')}
        </div>
        <div class="pm-foot">
          <button class="hdr-reset" data-pmopen="1" type="button">Open Music Library →</button>
          <button class="fp-done" data-pmplay="1" type="button" ${!matchCnt ? 'disabled' : ''}>🔀 Play Mix (${matchCnt})</button>
        </div>
      </div>
    </div>`;
  }

  /* ========================================================================
     MAIN PLAY HUB RENDER & EVENT DELEGATION
     ======================================================================== */
  function rerenderIfPlay() {
    if (!rootEl || !document.body.contains(rootEl)) rootEl = document.getElementById('view');
    if (!rootEl) return;
    const activeTab = document.querySelector('#tabs button.on');
    if (activeTab && activeTab.dataset.tab !== 'play') return;
    render(rootEl);
  }

  function render(container) {
    rootEl = container;
    ensureDeck();
    if (pair && !ws) connectSync();

    const eff = effectiveConsent();
    const ms = (window.LBApp && window.LBApp.musicSummary) ? window.LBApp.musicSummary() : { total: 0, now: null };
    const hasMusic = ms.total > 0;
    const pairLabel = !pair ? (hasMusic ? '📷 Link QR' : '📷 Link Partner (QR)') : (peerOnline ? '🟢 Live' : '🟣 Linked');
    const limCount = eff.blocked.size;
    const boundLabel = `🛡️ ${hasMusic ? 'Limits' : 'Boundaries'}${limCount || eff.maxNsfw < 5 ? ` (${limCount ? limCount + '🚫·' : ''}≤🌶${eff.maxNsfw})` : ''}`;
    const musicLabel = ms.now && !ms.now.paused ? '🎵 Playing' : '🎵 Music';

    let body = '';
    if (curGame === '8ball') body = render8Ball();
    else if (curGame === 'tarot') body = renderTarot();
    else if (curGame === 'wheel') body = renderWheel();
    else if (curGame === 'swipe') body = renderSwipe();
    else if (curGame === 'role') body = renderSecretRole();
    else if (curGame === 'tip') body = renderSpicyTip();
    else if (curGame === 'quiz') body = renderQuiz();
    else if (curGame === 'profile') body = renderProfile();

    container.innerHTML = `<div class="play-wrap">
      <div class="play-toprow${hasMusic ? ' cols3' : ''}">
        <button class="ptop-btn ${pair ? (peerOnline ? 'live' : 'linked') : ''}" data-pmodal="pair" type="button">${pairLabel}</button>
        <button class="ptop-btn ${limCount || eff.maxNsfw < 5 ? 'active' : ''}" data-pmodal="consent" type="button">${boundLabel}</button>
        ${hasMusic ? `<button class="ptop-btn ${ms.now && !ms.now.paused ? 'active' : ''}" data-pmodal="music" type="button">${musicLabel}</button>` : ''}
      </div>
      <div class="play-nav">
        ${GAMES.map(([k, ic, lbl]) => `<button class="pnav-btn ${curGame === k ? 'on' : ''}" data-pgame="${k}" type="button"><i>${ic}</i><span>${lbl}</span></button>`).join('')}
      </div>
      ${body}
      ${modal === 'pair' ? renderPairModal() : ''}
      ${modal === 'consent' ? renderConsentModal() : ''}
      ${modal === 'music' ? renderMusicModal() : ''}
    </div>`;
  }

  /* ---------- Event Listeners ---------- */
  document.addEventListener('click', async e => {
    if (e.target.classList && e.target.classList.contains('p-modal-back')) {
      stopQrScanner(); modal = null; rerenderIfPlay(); return;
    }
    const el = e.target.closest(
      '[data-pgame],[data-pmodal],[data-pclose],[data-pairshare],[data-pairscan],[data-pairpaste],[data-pairreset],' +
      '[data-pmstyle],[data-pmtempo],[data-pmpreset],[data-pmplay],[data-pmprev],[data-pmtoggle],[data-pmnext],[data-pmsteer],[data-pmbad],[data-pmlike],[data-pmopen],' +
      '[data-ctab],[data-cmax],[data-climit],[data-cresetbad],[data-pbook],[data-pspeak],[data-pvote],' +
      '[data-g1deck],[data-dstick],[data-g1shake],[data-g2flip],[data-g2flipall],[data-g2lock],[data-g2redraw],[data-g2new],' +
      '[data-g3mode],[data-g3spin],[data-g3hold],[data-g3slotspin],' +
      '[data-g4size],[data-g4start],[data-g4vote],[data-g4passb],[data-g4share],[data-g4mail],[data-g4pick],[data-g4reset],' +
      '[data-g5spice],[data-g5deal],[data-g5star],[data-g5swap],[data-g5share],[data-g5mail],[data-g5seal],[data-g5clear],' +
      '[data-myidea],[data-p2idea],[data-g6ready],[data-g6p2go],[data-g6hint],[data-g6triv],[data-g6part],[data-g6p2turn],[data-g6raffle],[data-g6reset],' +
      '[data-g7ans],[data-g7prev],[data-g7share],[data-g7retake],' +
      '[data-g8deal],[data-g8send],[data-g8pick],[data-g8verdict],[data-g8back],[data-g8clear],[data-g8delkeep]'
    );
    if (!el) return;

    if (el.dataset.pgame) { curGame = el.dataset.pgame; LS.set('lb_pgame', curGame); rerenderIfPlay(); return; }
    if (el.dataset.pmodal) { stopQrScanner(); modal = el.dataset.pmodal; rerenderIfPlay(); return; }
    if (el.dataset.pclose) { stopQrScanner(); modal = null; rerenderIfPlay(); return; }

    // Music modal actions
    if (el.dataset.pmstyle !== undefined) { mPick.style = el.dataset.pmstyle; rerenderIfPlay(); return; }
    if (el.dataset.pmtempo !== undefined) { mPick.tempo = el.dataset.pmtempo; rerenderIfPlay(); return; }
    if (el.dataset.pmpreset) {
      const [st, tp] = el.dataset.pmpreset.split('|');
      mPick = { style: st, tempo: tp };
      if (window.LBApp && window.LBApp.playMusicMix) window.LBApp.playMusicMix(mPick);
      modal = null; rerenderIfPlay(); return;
    }
    if (el.dataset.pmplay) {
      if (window.LBApp && window.LBApp.playMusicMix) window.LBApp.playMusicMix(mPick);
      modal = null; rerenderIfPlay(); return;
    }
    if (el.dataset.pmprev) { if (window.LBApp && window.LBApp.prevMusicTrack) window.LBApp.prevMusicTrack(); setTimeout(rerenderIfPlay, 60); return; }
    if (el.dataset.pmtoggle) { if (window.LBApp && window.LBApp.toggleAudio) window.LBApp.toggleAudio(); setTimeout(rerenderIfPlay, 60); return; }
    if (el.dataset.pmnext) { if (window.LBApp && window.LBApp.nextMusicTrack) window.LBApp.nextMusicTrack(); setTimeout(rerenderIfPlay, 60); return; }
    if (el.dataset.pmsteer !== undefined) {
      if (window.LBApp && window.LBApp.setMusicTempo) window.LBApp.setMusicTempo(+el.dataset.pmsteer, { tapAgainPlays: true });
      rerenderIfPlay(); return;
    }
    if (el.dataset.pmbad) {
      if (window.LBApp && window.LBApp.banCurrentMusic) window.LBApp.banCurrentMusic();
      setTimeout(rerenderIfPlay, 60); return;
    }
    if (el.dataset.pmlike) {
      if (window.LBApp && window.LBApp.likeCurrentMusic) window.LBApp.likeCurrentMusic();
      rerenderIfPlay(); return;
    }
    if (el.dataset.pmopen) { modal = null; if (window.LBApp && window.LBApp.openMusicTab) window.LBApp.openMusicTab(mPick); return; }

    // Pair modal actions
    if (el.dataset.pairshare) {
      const p = ensurePairCreated();
      await shareOrCopy(`${baseAppUrl()}#pair=${p.room}.${p.key}`, 'Link Luisterbieb Play', 'Tap to link our phones for Luisterbieb Play:');
      return;
    }
    if (el.dataset.pairscan) { startQrScanner(); return; }
    if (el.dataset.pairpaste) {
      let raw = '';
      try { if (navigator.clipboard && navigator.clipboard.readText) raw = await navigator.clipboard.readText(); } catch {}
      if (!raw) raw = prompt('Paste the Partner Link here:') || '';
      if (raw) handlePastedPairLink(raw);
      return;
    }
    if (el.dataset.pairreset) {
      stopQrScanner(); disconnectSync();
      pair = { room: randId(12), key: randId(32), side: 'A', liveSync: true, pairedAt: Date.now() };
      peerConsent = null; LS.del('lb_play_pconsent');
      LS.set('lb_play_pair', pair);
      connectSync();
      toast('Generated fresh QR pairing code.');
      rerenderIfPlay(); return;
    }

    // Consent modal actions
    if (el.dataset.ctab) { consentTab = el.dataset.ctab; rerenderIfPlay(); return; }
    if (el.dataset.cmax) {
      const tgt = (!pair && consentTab === 'p2') ? localP2Consent : myConsent;
      tgt.maxNsfw = +el.dataset.cmax;
      if (!pair && consentTab === 'p2') { localP2Consent.enabled = true; LS.set('lb_play_p2consent', localP2Consent); }
      else { LS.set('lb_play_consent', myConsent); publishMyConsent(); }
      rerenderIfPlay(); return;
    }
    if (el.dataset.climit) {
      const k = el.dataset.climit;
      const tgt = (!pair && consentTab === 'p2') ? localP2Consent : myConsent;
      const s = new Set(tgt.blocked || []);
      s.has(k) ? s.delete(k) : s.add(k);
      tgt.blocked = [...s];
      if (!pair && consentTab === 'p2') { localP2Consent.enabled = true; LS.set('lb_play_p2consent', localP2Consent); }
      else { LS.set('lb_play_consent', myConsent); publishMyConsent(); }
      rerenderIfPlay(); return;
    }
    if (el.dataset.cresetbad) {
      for (const [k, v] of Object.entries(cardVotes)) if (v === -1) delete cardVotes[k];
      LS.set('lb_play_votes', cardVotes);
      publishMyConsent();
      toast('Restored hidden cards'); rerenderIfPlay(); return;
    }

    // Card actions
    if (el.dataset.pbook) {
      const [bid, pg] = el.dataset.pbook.split('|');
      if (window.LBApp) window.LBApp.openBookPage(bid, +pg || 1);
      return;
    }
    if (el.dataset.pspeak !== undefined) { speakLine(el.dataset.pspeak); return; }
    if (el.dataset.pvote) {
      const [cid, vv] = el.dataset.pvote.split('|'), nv = +vv;
      cardVotes[cid] = cardVotes[cid] === nv ? 0 : nv;
      if (!cardVotes[cid]) delete cardVotes[cid];
      LS.set('lb_play_votes', cardVotes);
      if (nv === -1) { publishMyConsent(); toast('Card hidden from future draws.'); }
      rerenderIfPlay(); return;
    }

    // Game 1: 8-Ball
    if (el.dataset.g1deck) { g1.deckFilter = el.dataset.g1deck; rerenderIfPlay(); return; }
    if (el.dataset.dstick !== undefined && el.dataset.dsctx === 'g1') {
      const { lo, hi, cap } = g1Bounds();
      const v = Math.max(1, Math.min(cap, +el.dataset.dstick || 1));
      const dMin = Math.abs(v - lo), dMax = Math.abs(v - hi);
      if (dMin < dMax || (dMin === dMax && v < lo)) { g1.spiceMin = Math.min(v, hi); g1.spiceMax = hi; }
      else { g1.spiceMin = lo; g1.spiceMax = Math.max(v, lo); }
      LS.set('lb_play_g1spice', { min: g1.spiceMin, max: g1.spiceMax });
      syncG1SliderDOM(el.closest('.ds-box'));
      return;
    }
    if (el.dataset.g1shake) { draw8Ball(); return; }

    // Game 2: Tarot
    if (el.dataset.g2flip !== undefined) {
      g2.flipped[+el.dataset.g2flip] = true;
      if (pair && pair.liveSync !== false) sendSync('live', { t: 'g2_state', ...g2 });
      rerenderIfPlay(); return;
    }
    if (el.dataset.g2flipall) {
      g2.flipped = [true, true, true];
      if (pair && pair.liveSync !== false) sendSync('live', { t: 'g2_state', ...g2 });
      rerenderIfPlay(); return;
    }
    if (el.dataset.g2lock !== undefined) {
      const i = +el.dataset.g2lock; g2.locked[i] = !g2.locked[i];
      if (pair && pair.liveSync !== false) sendSync('live', { t: 'g2_state', ...g2 });
      rerenderIfPlay(); return;
    }
    if (el.dataset.g2redraw) { dealTarot(true); return; }
    if (el.dataset.g2new) { dealTarot(false); return; }

    // Game 3: Wheel & Slots
    if (el.dataset.g3mode) { g3.mode = el.dataset.g3mode; rerenderIfPlay(); return; }
    if (el.dataset.g3spin) { spinWheel(); return; }
    if (el.dataset.g3hold !== undefined) { const i = +el.dataset.g3hold; g3.holds[i] = !g3.holds[i]; rerenderIfPlay(); return; }
    if (el.dataset.g3slotspin) { spinSlots(); return; }

    // Game 4: Blind Swipe
    if (el.dataset.g4size) { g4.size = +el.dataset.g4size; rerenderIfPlay(); return; }
    if (el.dataset.g4start) { startSwipeRound(g4.size || 15, el.dataset.g4start === 'pass'); return; }
    if (el.dataset.g4vote) { voteSwipe(+el.dataset.g4vote); return; }
    if (el.dataset.g4passb) { g4.passTurn = 'B'; g4.idx = 0; LS.set('lb_play_swipe', g4); rerenderIfPlay(); return; }
    if (el.dataset.g4share !== undefined || el.dataset.g4mail !== undefined) {
      const isReply = el.dataset.g4share === '1' || el.dataset.g4mail === '1';
      const tok = await packHashObj({ roundId: g4.roundId, cards: g4.cards, votes: g4.myVotes, reply: isReply });
      const url = `${baseAppUrl()}#swipe=${tok}`;
      if (el.dataset.g4mail !== undefined) mailtoInvite('Tonight’s Blind Swipe Challenge 🔥', 'Swipe these cards privately on your phone—only our mutual matches will be revealed:', url);
      else await shareOrCopy(url, 'Blind Swipe Challenge 🔥', 'Swipe your picks privately—only our mutual matches will show:');
      return;
    }
    if (el.dataset.g4pick) { g4.winner = pickRandom(swipeMatches().all); rerenderIfPlay(); return; }
    if (el.dataset.g4reset) { g4 = { roundId: '', size: g4.size || 15, cards: [], myVotes: {}, peerVotes: {}, passTurn: '', idx: 0 }; LS.set('lb_play_swipe', g4); rerenderIfPlay(); return; }

    // Game 5 (#6): Secret Role
    if (el.dataset.g5spice) { g5.spice = +el.dataset.g5spice; rerenderIfPlay(); return; }
    if (el.dataset.g5deal) { await dealSecretRole(); return; }
    if (el.dataset.g5star && g5.active) {
      g5.active.starred = g5.active.starred || {};
      g5.active.starred[el.dataset.g5star] = !g5.active.starred[el.dataset.g5star];
      LS.set('lb_play_role', g5); rerenderIfPlay(); return;
    }
    if (el.dataset.g5swap !== undefined) { swapRehearsalLine(+el.dataset.g5swap); return; }
    if (el.dataset.g5share && g5.active && g5.active.partnerUrl) {
      await shareOrCopy(g5.active.partnerUrl, `Tonight ${g5.active.time}: ${g5.active.title}`, `🕯️ Sealed invitation for tonight (${g5.active.time}) — tap to open your secret role & lines:`);
      return;
    }
    if (el.dataset.g5mail && g5.active && g5.active.partnerUrl) {
      mailtoInvite(`💌 Sealed Invitation for Tonight (${g5.active.time}): ${g5.active.title}`,
        `Tonight at ${g5.active.time} — ${g5.active.setting}\n\nOpen this private link on your phone to read your secret role & rehearsal lines (I haven't seen yours!):`,
        g5.active.partnerUrl);
      return;
    }
    if (el.dataset.g5seal && g5.active) {
      g5.active.sealOpen = true; LS.set('lb_play_role', g5);
      if (pair) sendSync('live', { t: 'g5_seal', id: g5.active.id });
      rerenderIfPlay(); return;
    }
    if (el.dataset.g5clear) { g5.active = null; LS.set('lb_play_role', g5); rerenderIfPlay(); return; }

    // Game 6: Mixed Sex Quiz + 3-Wish Raffle + Hints
    if (el.dataset.myidea !== undefined) {
      const ideas = (deck.wishIdeas || FALLBACK_DECK.wishIdeas).filter(w => cardAllowed(w));
      const idea = ideas[+el.dataset.myidea];
      if (idea) {
        let slot = myWishes.findIndex(w => !w.trim());
        if (slot < 0) slot = 0;
        myWishes[slot] = idea.text;
        LS.set('lb_play_wishes', myWishes);
        rerenderIfPlay();
      }
      return;
    }
    if (el.dataset.p2idea !== undefined) {
      const ideas = (deck.wishIdeas || FALLBACK_DECK.wishIdeas).filter(w => cardAllowed(w));
      const idea = ideas[+el.dataset.p2idea];
      if (idea) {
        let slot = g6.p2Wishes.findIndex(w => !w.trim());
        if (slot < 0) slot = 0;
        g6.p2Wishes[slot] = idea.text;
        rerenderIfPlay();
      }
      return;
    }
    if (el.dataset.g6hint) {
      g6.hintsOpen = g6.hintsOpen || {};
      g6.hintsOpen[el.dataset.g6hint] = true;
      LS.set('lb_play_quiz', g6);
      rerenderIfPlay(); return;
    }
    if (el.dataset.g6ready) { lockWishesAndReady(el.dataset.g6ready === 'local'); return; }
    if (el.dataset.g6p2go) {
      if (g6.p2Wishes.some(w => w.trim().length < 3)) { toast('Fill in all 3 secret wishes for Partner 2 first!'); return; }
      g6.peerReady = true; g6.phase = 'play'; g6.p2Turn = false;
      LS.set('lb_play_quiz', g6); rerenderIfPlay(); return;
    }
    if (el.dataset.g6triv) {
      const [qid, oi] = el.dataset.g6triv.split('|');
      const map = (g6.localMode && g6.p2Turn) ? g6.peerAns : g6.myAns;
      map[qid] = { ans: +oi };
      const q = (g6.questions || []).find(x => x.id === qid);
      if (q) toast((+oi === q.ans ? '✓ Correct! ' : '✗ ') + (q.fact || ''), 4000);
      LS.set('lb_play_quiz', g6);
      if (pair && !g6.localMode) sendSync('live', { t: 'g6_ans', roundId: g6.roundId, ans: g6.myAns });
      rerenderIfPlay(); return;
    }
    if (el.dataset.g6part) {
      const [qid, oi] = el.dataset.g6part.split('|'), v = +oi;
      const map = (g6.localMode && g6.p2Turn) ? g6.peerAns : g6.myAns;
      const cur = map[qid] || {};
      if (cur.me === undefined) map[qid] = { me: v };
      else map[qid] = { ...cur, guess: v };
      LS.set('lb_play_quiz', g6);
      if (pair && !g6.localMode && map[qid].guess !== undefined) sendSync('live', { t: 'g6_ans', roundId: g6.roundId, ans: g6.myAns });
      rerenderIfPlay(); return;
    }
    if (el.dataset.g6p2turn) { g6.p2Turn = true; LS.set('lb_play_quiz', g6); rerenderIfPlay(); return; }
    if (el.dataset.g6raffle) { drawWinningWish(); return; }
    if (el.dataset.g6reset) {
      g6 = { roundId: '', size: 8, phase: 'setup', myReady: false, peerReady: false, questions: [], idx: 0, hintsOpen: {}, myAns: {}, peerAns: {}, raffleWinner: '', raffleIdx: -1, raffleWish: '', raffling: false, localMode: false, p2Wishes: ['', '', ''], p2Turn: false };
      LS.set('lb_play_quiz', g6); rerenderIfPlay(); return;
    }

    // Game 7: Erotic Profile
    if (el.dataset.g7ans) {
      const [qid, vv] = el.dataset.g7ans.split('|');
      g7.answers[qid] = +vv;
      const qs = (deck.profile || FALLBACK_DECK.profile).questions;
      if (g7.idx < qs.length - 1) g7.idx++;
      else { g7.showQuestions = false; publishMyProfile(); }
      LS.set('lb_play_prof', g7); rerenderIfPlay(); return;
    }
    if (el.dataset.g7prev) { g7.idx = Math.max(0, (g7.idx || 0) - 1); rerenderIfPlay(); return; }
    if (el.dataset.g7share) {
      const sc = computeProfileScores();
      if (pair) { publishMyProfile(); toast('Profile synced to partner’s phone!'); return; }
      const tok = await packHashObj({ scores: sc });
      await shareOrCopy(`${baseAppUrl()}#prof=${tok}`, 'My Erotic Archetype Profile 🧬', 'Open to compare our 5-dimension pleasure profiles side by side:');
      return;
    }
    if (el.dataset.g7retake) { g7.idx = 0; g7.answers = {}; g7.showQuestions = true; LS.set('lb_play_prof', g7); rerenderIfPlay(); return; }

    // Game 8: Undercover Spicy Tip
    if (el.dataset.g8deal) { dealSpicyTip(el.dataset.g8deal === 'both'); return; }
    if (el.dataset.g8send && g8.myMission) {
      const mode = el.dataset.g8send;
      const ch = { roundId: g8.myMission.roundId, tip: g8.myMission.tip, options: g8.myMission.options };
      if (mode === 'pair' && pair) {
        const targetSide = pair.side === 'B' ? 'A' : 'B';
        sendSync('tipGuess', { t: 'g8_challenge', forSide: targetSide, challenge: ch }, true);
        g8.myMission.sentGuess = true; LS.set('lb_play_tip', g8);
        toast('📲 Sent 4-choice guess card to your partner’s phone!');
        rerenderIfPlay();
      } else if (mode === 'local') {
        g8.localGuessState = { ...ch, pickedId: '', verdict: '' };
        g8.localGuessOpen = true;
        rerenderIfPlay();
      } else if (mode === 'share') {
        const tok = await packHashObj(ch);
        await shareOrCopy(`${baseAppUrl()}#tip=${tok}`, 'Guess My Secret Spicy Tip 🕵️', 'Tap to guess which secret bedroom move I just applied:');
      }
      return;
    }
    if (el.dataset.g8pick) {
      const [where, oid] = el.dataset.g8pick.split('|');
      const tgt = where === 'L' ? g8.localGuessState : g8.incomingGuess;
      if (tgt) {
        tgt.pickedId = oid;
        LS.set('lb_play_tip', g8);
        if (navigator.vibrate) navigator.vibrate(oid === tgt.tip.id ? [30, 50, 80] : 40);
        rerenderIfPlay();
      }
      return;
    }
    if (el.dataset.g8verdict) {
      const [where, verd] = el.dataset.g8verdict.split('|');
      const tgt = where === 'L' ? g8.localGuessState : g8.incomingGuess;
      if (!tgt || !tgt.tip) return;
      if (verd === 'keeper') {
        const item = { id: tgt.tip.id, title: tgt.tip.title, tip: tgt.tip.tip, bookId: tgt.tip.bookId, bookTitle: tgt.tip.bookTitle, page: tgt.tip.page, at: Date.now() };
        if (!keepers.some(k => k.id === item.id)) {
          keepers.unshift(item);
          LS.set('lb_play_keepers', keepers);
        }
        if (pair) sendSync('live', { t: 'g8_keeper', item });
        toast('💎 Saved to Our Keepers Playbook!');
      } else if (verd === 'nope') {
        cardVotes[tgt.tip.id] = -1;
        LS.set('lb_play_votes', cardVotes);
        publishMyConsent();
        toast('👎 Hidden from future draws.');
      } else {
        toast('🙂 Nice variation — cleared!');
      }
      if (where === 'L') { g8.localGuessOpen = false; g8.myMission = null; }
      else g8.incomingGuess = null;
      LS.set('lb_play_tip', g8);
      rerenderIfPlay(); return;
    }
    if (el.dataset.g8back) { g8.localGuessOpen = false; g8.myMission = null; LS.set('lb_play_tip', g8); rerenderIfPlay(); return; }
    if (el.dataset.g8clear) { g8.myMission = null; g8.localGuessOpen = false; LS.set('lb_play_tip', g8); rerenderIfPlay(); return; }
    if (el.dataset.g8delkeep !== undefined) { keepers.splice(+el.dataset.g8delkeep, 1); LS.set('lb_play_keepers', keepers); rerenderIfPlay(); }
  });

  document.addEventListener('input', e => {
    const el = e.target;
    if (el.classList && el.classList.contains('ds-in') && el.dataset.dsctx === 'g1') {
      const { cap } = g1Bounds();
      let v = Math.max(1, Math.min(cap, Math.round(parseFloat(el.value || '1'))));
      if (el.dataset.dsrole === 'min') {
        g1.spiceMin = v;
        if (g1.spiceMax < v) g1.spiceMax = v;
      } else {
        g1.spiceMax = v;
        if (g1.spiceMin > v) g1.spiceMin = v;
      }
      g1.spiceMax = Math.min(cap, g1.spiceMax);
      g1.spiceMin = Math.min(g1.spiceMin, g1.spiceMax);
      LS.set('lb_play_g1spice', { min: g1.spiceMin, max: g1.spiceMax });
      syncG1SliderDOM(el.closest('.ds-box'));
      return;
    }
    if (el.id === 'g5TimeIn') { g5.time = el.value; LS.set('lb_play_role', g5); }
    if (el.dataset && el.dataset.myw !== undefined) { myWishes[+el.dataset.myw] = el.value; LS.set('lb_play_wishes', myWishes); }
    if (el.dataset && el.dataset.p2w !== undefined) { g6.p2Wishes[+el.dataset.p2w] = el.value; }
  });

  document.addEventListener('change', e => {
    const el = e.target;
    if (el.id === 'pairLiveChk' && pair) { pair.liveSync = el.checked; LS.set('lb_play_pair', pair); }
    if (el.id === 'p2EnableChk') { localP2Consent.enabled = el.checked; LS.set('lb_play_p2consent', localP2Consent); rerenderIfPlay(); }
  });

  // Physical iPhone shake support for 8-Ball
  let lastShake = 0;
  window.addEventListener('devicemotion', e => {
    if (curGame !== '8ball' || modal) return;
    const a = e.accelerationIncludingGravity;
    if (!a) return;
    const mag = Math.abs(a.x || 0) + Math.abs(a.y || 0) + Math.abs(a.z || 0);
    if (mag > 34 && Date.now() - lastShake > 1600) { lastShake = Date.now(); draw8Ball(); }
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && modal) { stopQrScanner(); modal = null; rerenderIfPlay(); }
  });

  window.addEventListener('hashchange', () => consumeUrlHash());

  // Boot check: run immediately so #pair/#role/#swipe/#tip/#prof opens straight into Play
  (async () => {
    const hadHash = await consumeUrlHash();
    if (pair) connectSync();
    const activeTab = document.querySelector('#tabs button.on');
    if (!hadHash && activeTab && activeTab.dataset.tab === 'play') {
      const v = document.getElementById('view');
      if (v) render(v);
    }
  })();

  return { render, checkBootHash };
})();
