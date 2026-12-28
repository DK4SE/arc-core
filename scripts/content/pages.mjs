/** Where each rule stands in the books of 2024: identifier:page. Written by tests/sheet/find-pages.mjs. */
export const PAGES = {
  PHB: `abjure-foes:111 acid-arrow:297 action-surge:91 addled:107 adrenaline-rush:195 agonizing-blast:155 alert:200
    ambush:94 animal-friendship:239 antimagic-field:241 arcane-apotheosis:141 arcane-charge:98 arcane-hand:246
    arcane-recovery:166 arcane-sword:302 arcane-ward:172 archdruid:82 armor-of-agathys:243 arms-of-hadar:243
    assassinate:134 aura-of-alacrity:115 aura-of-courage:111 aura-of-devotion:114 aura-of-life:244
    aura-of-protection:111 aura-of-purity:244 aura-of-vitality:244 aura-of-warding:116 avatar-of-battle:77
    avenging-angel:117 bait-and-switch:94 ball-bearings:224 bane:245 banishing-smite:245 banishment:245
    bardic-inspiration:59 basic-armor:219 basic-conditions:29 basic-fire:362 basic-held:367 basic-kinds:28
    basic-legality:15 basic-range:26 basic-saves:11 basic-shelter:25 basic-sight:26 basic-water:27
    bastion-of-law:147 battering-roots:56 battle-magic:67 beacon-of-hope:245 befuddlement:245
    beguiling-defenses:159 beguiling-magic:65 beguiling-twist:125 bend-luck:149 bestow-curse:246
    bewitching-magic:160 bigbys-hand:246 black-tentacles:270 blade-barrier:247 blade-ward:247 blessed-healer:74
    blessed-strikes:71 blessed-strikes-divine-strike:71 blessed-strikes-potent-spellcasting:71
    blessing-of-the-trickster:75 blight:247 blinding-smite:247 blindness-deafness:248 blink:248 blur:248
    boon-of-combat-prowess:199 boon-of-dimensional-travel:210 boon-of-energy-resistance:210 boon-of-fate:210
    boon-of-fortitude:199 boon-of-irresistible-offense:199 boon-of-recovery:211 boon-of-spell-recall:211
    boon-of-the-night-spirit:211 branches-of-the-tree:56 brave:193 break-free:367 brutal-stagger:53
    brutal-strike:53 brutal-sunder:53 bulwark-of-force:99 call-lightning:248 calm-emotions:249 caltrops:224
    careful-spell:141 celestial-resilience:161 celestial-revelation:186 channel-divinity:70
    channel-divinity-cleric:70 charger:202 charm-monster:249 charm-person:249 chill-touch:249 chromatic-orb:249
    circle-of-power:250 clairvoyant-combatant:163 cloak-of-shadows:105 clockwork-cavalcade:147 cloud-of-daggers:251
    cloudkill:251 colossus-slayer:127 command:251 commanders-strike:94 commanding-presence:95 compelled-duel:252
    compulsion:252 confusion:253 conjure-animals:254 conjure-barrage:254 conjure-celestial:254
    conjure-minor-elementals:255 conjure-volley:255 conjure-woodland-beings:255 contact-other-plane:255
    contagion:256 cordon-of-arrows:258 corona-of-light:75 cosmic-omen:89 countercharm:61 counterspell:258
    crown-of-madness:259 crusaders-mantle:259 crusher:203 crusher-critical:203 cunning-strike:130 cutting-words:66
    dark-ones-blessing:161 dark-ones-own-luck:162 dazzling-footwork:64 death-strike:134 death-ward:261
    defensive-duelist:203 defensive-tactics:127 deflect-attacks:102 delayed-blast-fireball:261 destructive-wave:261
    devious-strikes:131 disarming-attack:95 disciple-of-life:73 disciplined-survivor:103 disengage:15
    disintegrate:263 dispel-evil-and-good:72 dispel-magic:264 dissonant-whispers:264 distant-spell:141
    distracting-strike:95 divine-fury:57 divine-smite:265 divine-strike:71 divine-word:265 dodge:15
    dominate-beast:265 dominate-monster:265 dominate-person:266 draconic-flight:187 dread-ambusher:125
    dreadful-strikes:124 dual-wielder:203 dueling:209 durable:203 dwarven-resilience:188 earthquake:267
    elder-champion:116 eldritch-blast:267 eldritch-mind:155 eldritch-smite:155 eldritch-spear:155
    eldritch-strike:98 elemental-adept:203 elemental-adept-acid:203 elemental-adept-cold:203
    elemental-adept-fire:203 elemental-adept-lightning:203 elemental-adept-thunder:203 elemental-affinity:148
    elemental-affinity-acid:148 elemental-affinity-cold:148 elemental-affinity-fire:148
    elemental-affinity-lightning:148 elemental-affinity-poison:148 elemental-attunement:106 elemental-epitome:106
    elemental-fury:81 elemental-fury-potent-spellcasting:81 elemental-fury-primal-strike:81 elusive:131
    empowered-evocation:174 empowered-spell:142 empowered-strikes:103 enlarge-reduce:268 ensnaring-strike:268
    envenom-weapons:134 escape-the-horde:127 evards-black-tentacles:270 evasion:103 evasive-footwork:95
    expeditious-retreat:143 expert-divination:173 extended-spell:142 extra-attack:53 eyebite:270 faerie-fire:271
    fanatical-focus:57 fear:271 feather-fall:271 feign-death:271 feinting-attack:95 fey-ancestry:190
    finger-of-death:273 fire-shield:274 fires-burn:192 flaming-sphere:275 fleet-step:107 flesh-to-stone:275
    flurry-of-blows:102 flurry-of-healing-and-harm:104 foe-slayer:121 foresight:276 fount-of-moonlight:277
    frenzy:54 friends:277 frosts-chill:192 full-of-stars:89 gaseous-form:277 geas:278 gift-of-the-protectors:156
    globe-of-invulnerability:279 glorious-defense:115 gnomish-cunning:191 goading-attack:95 goodberry:280
    grapple:377 grappler:204 grasping-vine:280 grease:280 great-weapon-fighting:209 great-weapon-master:204
    greater-restoration:281 guarded-mind:99 guardian-of-faith:281 guided-strike:77 guiding-bolt:282
    gust-of-wind:282 hail-of-thorns:283 hand-of-harm:104 hand-of-ultimate-mercy:105 harm:283 haste:284 heal:284
    healer:201 healers-kit:225 heat-metal:284 heavy-armor-master:204 heightened-focus:103 heightened-spell:142
    hellish-rebuke:284 help:15 help-attack:368 heroic-inspiration:13 heroic-warrior:96 heroism:285 hex:285 hide:15
    hideous-laughter:163 hills-tumble:192 hold-monster:285 hold-person:286 holy-aura:286 holy-nimbus:114
    homing-strikes:136 horde-breaker:127 hunger-of-hadar:286 hunters-lore:127 hunters-mark:287 hunters-prey:127
    hurl-through-hell:162 hypnotic-pattern:287 ice-knife:287 illusory-self:175 imprisonment:288
    improved-circle-forms:87 improved-cunning-strike:131 improved-duplicity:76 improved-elemental-fury:81
    improved-shadow-step:105 improved-war-magic:98 improved-warding-flare:75 improvised:369 incendiary-cloud:288
    indomitable:92 indomitable-might:53 innate-sorcery:140 insect-plague:289 inspiring-leader:204
    inspiring-movement:64 inspiring-smite:114 instinctive-pounce:53 interception:209 intimidating-presence:54
    invisibility:289 invoke-duplicity:75 irresistible-dance:303 jallarzis-storm-of-radiance:289 knocked-out:370
    know-your-enemy:94 lay-on-hands:109 leading-evasion:65 lesser-restoration:291 levitate:291 lifedrinker:156
    lightning-arrow:292 living-legend:115 lucky:201 lunar-form:87 lunging-attack:95 mage-slayer:205
    magic-circle:293 magic-missile:295 magic-resistance:327 magical-ambush:133 maneuvering-attack:95
    mantle-of-inspiration:65 mantle-of-majesty:65 martial-arts:101 mass-heal:296 mass-suggestion:296
    mastery-cleave:214 mastery-graze:214 mastery-push:214 mastery-sap:214 mastery-slow:318 mastery-topple:214
    mastery-vex:214 maze:296 meld-into-stone:296 melfs-acid-arrow:169 menacing-attack:95 mind-sliver:298
    mindless-rage:54 mirror-image:299 mislead:299 misty-escape:159 monks-focus:101 moonbeam:300 moonlight-step:87
    mordenkainens-sword:302 multiattack-defense:127 musician:201 natural-recovery:85 natures-sanctuary:86
    natures-ward:85 natures-wrath:115 oceanic-gift:88 oil:227 open-hand-technique:107 ottos-irresistible-dance:303
    overchannel:174 pack-tactics:348 parry:95 parry-maneuver:95 peerless-skill:67 perfect-focus:103
    persistent-rage:53 phantasmal-force:304 phantasmal-killer:304 physicians-touch:104 piercer:206 poisoner:206
    polearm-master:206 portent:173 potent-cantrip:174 power-of-the-wilds:55 power-word-fortify:306
    power-word-heal:306 power-word-kill:306 power-word-stun:306 precise-hunter:121 precision-attack:95
    preserve-life:73 primal-strike:81 prismatic-spray:307 prismatic-wall:308 projected-ward:172 protection:209
    protection-from-evil-and-good:309 protection-from-poison:310 psionic-power:98 psionic-sorcery:146
    psychic-blades:136 psychic-defenses:146 psychic-spells:163 psychic-veil:136 psychic-veil-unseen:136
    pushing-attack:95 put-out-fire:362 quickened-spell:142 quivering-palm:107 radiance-of-the-dawn:74
    radiant-soul:160 rage:51 rage-of-the-gods:57 rage-of-the-wilds:55 raise-dead:310 rally:95
    ray-of-enfeeblement:311 ray-of-sickness:311 ready:15 reckless-attack:52 regenerate:311 relentless:94
    relentless-avenger:117 relentless-endurance:195 relentless-hunter:121 relentless-rage:53 remarkable-athlete:96
    remove-curse:312 rend-mind:136 repelling-blast:157 resilient-sphere:303 resistance:312 resourceful:194
    restore-balance:146 restoring-touch:111 resurrection:312 retaliation:54 revelation-in-flesh:146
    reverse-gravity:312 revivify:312 riposte:95 sanctuary:313 savage-attacker:201 scorching-ray:313
    sculpt-spells:174 sear-undead:71 searing-smite:314 searing-vengeance:161 seeking-spell:142 self-restoration:103
    sentinel:207 shadow-step:105 shadowy-dodge:126 shared-distraction:76 sharpshooter:207 shatter:316 shield:316
    shield-master:207 shining-smite:316 shocking-grasp:316 shove-prone:377 shove-push:377 silence:316 skulker:208
    slasher:208 slasher-critical:208 sleep:317 sleet-storm:317 slow:318 slow-fall:103 smite-of-protection:114
    sneak-attack:129 sorcery-incarnate:141 soul-of-vengeance:117 speedy:208 spell-resistance:173 spell-sniper:208
    spell-thief:133 spike-growth:319 spirit-guardians:319 spiritual-weapon:319 stabilize:368 staggering-smite:112
    stalkers-flurry:126 stand-up:370 starry-form:88 starry-wisp:320 steady-aim:130 steel-wind-strike:320
    steps-of-the-fey:159 still-the-vibrations:107 stinking-cloud:321 stones-endurance:192 storm-of-vengeance:321
    stormborn:87 storms-thunder:192 stride-of-the-elements:106 stroke-of-luck:131 studied-attacks:92
    stunning-strike:103 subtle-spell:142 suggestion:321 sunbeam:329 sunburst:329 superior-defense:103
    superior-hunters-defense:127 superior-hunters-prey:127 superior-inspiration:61 supreme-healing:74
    supreme-sneak:137 survivor:96 sweeping-attack:95 swift-quiver:329 symbol:329 synaptic-static:330
    tactical-assessment:95 tactical-master:92 tactical-mind:91 tactical-shift:92 tamed-surge:150 tandem-footwork:64
    tashas-hideous-laughter:62 tavern-brawler:202 telekinesis:331 telekinetic:208 telekinetic-adept:99
    telekinetic-master:99 thiefs-reflexes:137 thorn-whip:333 thought-shield:163 thrown-weapon-fighting:210
    thunderous-smite:334 thunderwave:334 tides-of-chaos:149 time-stop:334 toll-the-dead:334 trance-of-order:147
    transmuted-spell:142 travel-along-the-tree:56 tree-stride:335 tricksters-transposition:76 trip-attack:95
    true-resurrection:336 true-strike:336 twinned-spell:142 unarmed-fighting:210 unarmed-strike:377
    unbreakable-majesty:66 uncanny-dodge:131 uncanny-metabolism:102 undead-fortitude:359 undying-sentinel:116
    vampiric-touch:337 versatile-trickster:133 vicious-mockery:337 vitality-of-the-tree:56 vitriolic-sphere:337
    vow-of-enmity:117 wall-of-fire:338 wall-of-ice:339 wall-of-thorns:339 war-caster:209 war-magic:98 war-priest:77
    warding-bond:340 warding-flare:74 warping-implosion:146 web:340 weird:341 wild-magic-surge:149 wish:341
    witch-bolt:343 word-of-radiance:343 words-of-creation:61 wrath-of-the-sea:87 wrathful-smite:343
    yolandes-regal-presence:343 zealous-presence:57 zone-of-truth:343`,
  DMG: `absorption-ioun-stone:273 adamantine-armor:227 arrow-catching-shield:231 brooch-of-shielding:241
    cloak-of-displacement:244 dagger-of-venom:248 dazzling-hues:297 dragon-scale-mail:254 dragon-slayer:254
    dust-of-disappearance:255 dwarven-thrower:256 elixir-of-health:257 executioners-axe:259 giant-slayer:264
    gloves-of-missile-snaring:265 greater-absorption-ioun-stone:273 hammer-of-thunderbolts:265 holy-avenger:269
    luck-blade:275 mace-of-disruption:276 mace-of-smiting:276 mace-of-terror:276 mantle-of-spell-resistance:276
    necklace-of-adaptation:280 nine-lives-stealer:281 oathbow:282 pearl-of-power:284 periapt-of-wound-closure:284
    quarterstaff-of-the-acrobat:291 ring-appear:293 ring-of-elemental-command:292 ring-of-evasion:293
    ring-of-feather-falling:293 ring-of-free-action:293 ring-of-shooting-stars:294 ring-of-spell-turning:295
    ring-of-the-ram:296 ring-of-warmth:296 ring-vanish:293 robe-of-scintillating-colors:297
    robe-of-the-archmagi:298 rod-of-absorption:299 rod-of-lordly-might:300 scarab-of-protection:302
    shield-of-missile-attraction:304 spellguard-shield:305 staff-of-striking:309 staff-of-the-magi:310
    staff-of-thunder-and-lightning:311 staff-of-withering:312 sun-blade:312 sword-of-life-stealing:314
    sword-of-sharpness:314 sword-of-wounding:314 talisman-of-pure-good:314 talisman-of-ultimate-evil:315
    vorpal-sword:318`,
  MM: `blood-frenzy:264 bloodied-frenzy:37 burst-of-ingenuity:291 deflect-missile:300 detach:90 ethereal-jaunt:239
    ethereal-stride:226 pursuit:224 redirect-attack:143 shape-shift:15 whirlwind-of-sand:221`
};
