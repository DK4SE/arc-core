<img src="../../assets/strip.webp" alt="" width="100%">

<p align="center"><a href="../../README.md">Home</a> · <a href="../README.md">Documents</a> · <a href="README.md">Overview</a> · <a href="rules.md">Rules</a> · <a href="api.md">API</a> · <a href="testing.md">Testing</a> · <b>Cases</b> · <a href="decisions.md">Decisions</a> · <a href="rule-sheet.md">Rule sheet</a></p>

# The 21 cases

Hard rules of the 2024 books, and what has to come out of them. The results were written down from the book before any rule sheet was. Each situation is a test with fixed dice. What must **not** happen counts as much as what must. Where the text leaves something open, the page says how ARC reads it, and whether that comes from the book or is a ruling.

This page is made from `tests/sheet/cases.mjs`. How the cases are used: [The rule sheet](rule-sheet.md).

## 1. Quivering Palm

_Player's Handbook, page 107._

- **A level 17 monk with 8 Focus Points and two attacks. Creature A beside them.** An Unarmed Strike hits A, and 4 points start the vibrations. The monk gives up the second attack to end them. A fails the Constitution save and takes 10d12 Force damage.
- **The same, on the next turn, with the whole action. A makes the save.** Half of the damage. After that there is nothing left to end.
- **A carries the vibrations. The monk hits B and wants to start them there. The GM has ruled that new ones replace the old.** B carries them, and A no longer does. Nobody is hurt by that. The monk then lets them go, for free and without harm.
- **A monk with a sword; then with 3 points left; then on another plane; and 17 days later.** The sword starts nothing. Without 4 points nothing starts. Nothing is ended across planes. After 17 days the vibrations are gone.

Must not happen:

- Two creatures carry the vibrations of the same monk
- Ending vibrations hurts a creature that carries none
- The vibrations hurt before the monk ends them
- A weapon starts the vibrations: only an Unarmed Strike does
- They are ended while monk and target are on different planes
- They start without 4 Focus Points
- They outlive as many days as the monk has levels

Where the text leaves room:

- Only one creature can carry them. The book does not say whether a second hit ends the first ones, or cannot start new ones. **ARC:** New vibrations end the old ones.

## 2. Counterspell

_Player's Handbook, page 258._

- **A mage casts Fireball with a level 3 slot, 40 feet from a wizard with Counterspell. The mage fails the save.** No Fireball. The mage keeps the slot and has used the action. The wizard has used a slot and the Reaction.
- **The same, and the mage makes the save.** The Fireball goes off, and both slots are gone.
- **The wizard answers, and a friend of the mage answers the answer.** The wizard's Counterspell is stopped: that slot stays, the Reaction is wasted, and the Fireball goes off.
- **The caster is 65 feet away; then near, with a spell that has no components; then the mage would answer in the turn of a slot already spent.** Too far, or without components, nobody is asked. In the end the wizard answers the last Fireball, and the mage cannot answer back.

Must not happen:

- The stopped spell does something anyway
- The stopped caster loses the spell slot
- The stopped caster gets the action back
- It answers a spell without Verbal, Somatic or Material components
- It answers a caster more than 60 feet away or out of sight
- Somebody who has already spent a slot this turn answers with another one

Where the text leaves room:

- Whether the one who answers is told which spell is being cast before deciding. **ARC:** Only that a spell is being cast.

## 3. Shield

_Player's Handbook, page 316._

- **A wizard with AC 13 is hit by a 16. A second attack totals 17.** Shield makes the AC 18: both attacks miss. When the wizard's next turn starts, the AC is 13 again.
- **The attack is a natural 20.** Shield can be cast, and the Critical Hit still hits.
- **Three darts of Magic Missile: two at the wizard, one at a friend.** The wizard is targeted, casts Shield and takes nothing. The friend's dart lands.
- **A Fireball instead of an attack.** Shield is not offered.

Must not happen:

- It turns a Critical Hit into a miss
- The bonus is still there once the caster's next turn has started
- Magic Missile hurts who has Shield up
- It is offered against a spell that asks for a save

Where the text leaves room:

- Whether the player is told the attack's total before deciding, or offered Shield also when it cannot help. **ARC:** Shield is offered at every hit, without the total and without saying whether it helps.

## 4. Giant Toad: Bite and Swallow

_Monster Manual, page 360._

- **The toad bites a Medium creature, and swallows it on its next turn.** The bite deals Piercing and Poison damage and grapples (escape DC 12). Swallowed: no longer Grappled, but Blinded and Restrained, with Total Cover. 3d6 Acid at the end of each of the toad's turns.
- **Another creature near, a Large one, and a full stomach.** It cannot swallow who it does not hold, a Large creature is bitten but not held, and with someone inside it neither bites nor swallows.
- **A creature is inside when the toad drops to 0 Hit Points.** It is no longer Restrained. It can leave for 5 feet of movement, and comes out Prone.
- **The toad holds a creature and is Stunned.** The grapple ends, as every grapple does when the grappler is Incapacitated.

Must not happen:

- It swallows a creature it is not grappling
- It holds or swallows a Large creature
- It swallows a second creature while one is inside
- It bites while a creature is inside
- The swallowed creature stays Grappled
- The acid burns on the victim's turns
- The victim leaves a dead toad without being Prone

Where the text leaves room:

- Total Cover protects from outside. The book does not say what the victim can do to the toad from inside. **ARC:** It may attack the toad.

## 5. Medusa: Petrifying Gaze

_Monster Manual, page 205._

- **A creature in the 30-foot Cone fails the first save and the second one.** Restrained at once. At the end of its next turn it saves again, and is Petrified instead of Restrained.
- **It fails first, and makes the second save. Another one, outside of the Cone, is left alone.** It is free again, and no later save comes.
- **The GM says the medusa sees itself in a mirror inside the Cone. It fails its save.** The medusa is Restrained. Its next turn is the one after this: the second save comes at the end of that one.

Must not happen:

- The first failure petrifies
- The second save comes at the end of the turn in which the gaze landed
- The creature is Restrained and Petrified by the gaze at the same time
- It repeats the save after it stopped being Restrained
- The gaze is used again before a 5 or 6 brings it back

Where the text leaves room:

- The text gives Petrified no end. **ARC:** It lasts until magic ends it.

For the GM to decide in the scene:

- Whether there is a reflection in the Cone, and whether the medusa sees it

## 6. Spirit Guardians

_Player's Handbook, page 319._

- **A level 5 cleric casts it with an enemy and a spared friend beside them.** Nothing on casting. The enemy's Speed is halved. When the enemy ends its turn there it saves: 3d8 Radiant damage, or half. The friend is left alone.
- **The enemy walks in on its turn and ends the turn there. Then the cleric walks away and back.** One save for its turn. A new one in the cleric's turn, when the area enters its space, and only one.
- **Cast with a level 4 slot. Later the cleric is hurt and fails the save for Concentration.** 4d8 damage instead of 3d8. When Concentration ends, the area and the slow Speed are gone.

Must not happen:

- A creature the caster spared is slowed or has to save
- The caster is slowed or has to save
- One creature saves twice in the same turn
- Creatures save when the spell is cast, without the area entering their space
- It goes on after Concentration ends

Where the text leaves room:

- Whether the area appearing on a creature counts as entering its space. The table can read it both ways. **ARC:** No save when the Emanation appears.

## 7. Summon Beast

_Player's Handbook, page 322._

- **A druid casts it with a level 4 slot and chooses Land.** A spirit with AC 15 and 40 Hit Points, an ally, that acts right after the druid. On command it makes two Rend attacks for 1d8 + 8.
- **A Land spirit attacks a creature with the druid beside it. The spell was refused 95 feet away.** Advantage on the attack: the better of two dice.
- **The druid gives no command.** It takes the Dodge action.
- **The spirit drops to 0 Hit Points. In another fight the druid falls Unconscious.** It disappears both times.

Must not happen:

- The spirit rolls Initiative or acts before its caster
- The spirit is still there at 0 Hit Points or after the spell
- Commanding it costs the caster something
- Without a command it attacks
- It appears in a space that is taken, out of sight or beyond 90 feet

Where the text leaves room:

- Who rolls and moves the spirit: the book says it obeys the caster. **ARC:** The player of the caster.

## 8. Aura of Protection

_Player's Handbook, page 111._

- **A paladin with Charisma +3. A friend 10 feet away, one 15 feet away, an enemy beside them. Each saves against DC 13 and rolls a 10.** The paladin and the near friend succeed with 13. The far friend and the enemy fail.
- **The paladin is Stunned.** No bonus for anybody, until it passes.
- **A second paladin with Charisma +1 stands there too; and one with Charisma -1 alone.** +3, not +4. A paladin with a negative modifier still gives +1.

Must not happen:

- It helps while the paladin is Incapacitated
- Two paladins' auras add up
- It helps enemies
- It helps beyond 10 feet

Where the text leaves room:

- With two paladins near, how the creature chooses which aura it benefits from. **The book, elsewhere:** The creature chooses, and it benefits from only one paladin's auras. The better one counts by itself when the other brings nothing more.

## 9. Werewolf: Shape-Shift and Bite

_Monster Manual, page 327._

- **In humanoid form it cannot bite. As a hybrid it is Large. Its bite curses a Humanoid, who later drops to 0 Hit Points.** The Humanoid becomes a Werewolf with 10 Hit Points instead of dying.
- **The Humanoid makes the save, and is bitten again the next round, and again a day later.** Immune to this werewolf's curse for 24 hours: no save the second time, a new save after a day.
- **It bites a horse; then it brings an uncursed Humanoid to 0 Hit Points with one bite.** The horse only takes damage. The Humanoid falls and does not turn.

Must not happen:

- It bites in humanoid form
- A creature that is not a Humanoid is cursed
- A creature that made the save is cursed by the same werewolf within 24 hours
- The bite that brings a creature to 0 Hit Points turns it, if it was not cursed before
- Changing shape changes its Hit Points or AC

For the GM to decide in the scene:

- The new werewolf is under the GM's control: what it does is up to the GM

## 10. Adult Red Dragon: Legendary Resistance and Legendary Actions

_Monster Manual, page 255._

- **The dragon fails a save and chooses to succeed. The next save it makes by itself.** One of three uses is gone. The second time nothing is offered.
- **Three heroes end their turns one after the other.** Fiery Rays after the first. Not again after the second: Pounce instead, half its Speed and one Rend. After its own turn the uses are back.
- **The dragon casts Command as a Legendary Action, wants to do it again, and to use Fiery Rays in its own turn.** Once is allowed, and neither of the others.
- **On its turn the dragon uses Multiattack, and gives up one attack for Scorching Ray.** Two Rend attacks and one Scorching Ray. It cannot give up two.

Must not happen:

- It takes a Legendary Action in its own turn
- It takes Fiery Rays or Commanding Presence twice before its next turn
- It takes a fourth Legendary Action before its next turn
- Legendary Resistance is offered after a save it made
- Multiattack swaps more than one attack for Scorching Ray

For the GM to decide in the scene:

- Whether the dragon is in its lair: then it has 4 Legendary Resistances and 4 Legendary Actions

## 11. Zombie: Undead Fortitude

_Monster Manual, page 346._

- **A zombie with 8 Hit Points and Constitution +3 takes 10 Slashing damage, then 5 more.** DC 15: it rolls 12 and stays at 1. Then DC 10: it rolls 4 and falls.
- **20 damage at once.** DC 25: a 19 is not enough.
- **Radiant damage; and a Critical Hit on another zombie.** No save: both fall.

Must not happen:

- It saves against Radiant damage
- It saves after a Critical Hit
- A successful save gives back more than 1 Hit Point
- The DC ignores the damage taken

Where the text leaves room:

- What to do when only a part of the damage is Radiant, as with Divine Smite. **ARC:** Any Radiant part stops it.

## 12. Hold Person

_Player's Handbook, page 286._

- **A level 3 slot on two Humanoids. Both fail. At the end of its turn A succeeds, B fails.** Both Paralyzed: hits from 5 feet away are Critical Hits. A is free, B is not.
- **A Paralyzed creature is struck with a sword from 5 feet away: 11 and 6 on the two dice of Advantage.** A Critical Hit: 2d8 + 3.
- **The mage takes 24 damage and fails the save (DC 12).** Nobody is Paralyzed anymore.

Must not happen:

- It holds something that is not a Humanoid
- A level 2 slot holds two creatures
- Somebody stays Paralyzed after Concentration ends
- One target's success frees the others

Where the text leaves room:

- What happens to the slot if the chosen creature only looks like a Humanoid. **The book, elsewhere:** The slot is spent, and the target seems to have made its save.

## 13. Thunderwave

_Player's Handbook, page 334._

- **Two enemies in front and one behind. The first fails, the second succeeds.** One roll of 2d8, here 9: the first takes 9 and is pushed 10 feet, the second takes 4 and stays. The one behind is not touched.
- **The same with a level 3 slot.** 4d8.

Must not happen:

- Who makes the save is pushed
- The caster is hurt
- Somebody outside of the 15-foot Cube is hurt
- Damage is rolled again for each creature

For the GM to decide in the scene:

- Which objects are not secured, and where they end up

## 14. Divine Smite

_Player's Handbook, page 265._

- **A sword hits a zombie-like Undead. The paladin smites with a level 2 slot.** 1d8 + 3 and 4d8 Radiant damage: two for level 1, one for the slot, one for the Undead. The Bonus Action and the slot are spent.
- **A natural 20 against a Humanoid, with a level 1 slot.** The dice of both are doubled: 2d8 + 3 and 4d8.
- **A miss with the sword; then a hit with a bow.** Nobody is asked.

Must not happen:

- It answers a hit with a ranged weapon
- It is offered after a miss
- It is used twice in a turn: it takes the Bonus Action
- Its dice are not doubled by a Critical Hit

## 15. Rage

_Player's Handbook, page 51._

- **A level 5 barbarian rages, strikes with an axe, slings a stone, and is hit for 11 Slashing damage.** +2 damage with the axe, nothing extra with the sling. Half of 11 is 5. Strength saves have Advantage. No spells.
- **It attacks on its next turn, spends a Bonus Action on the one after, and does nothing on the fourth.** The Rage goes on twice, and ends at the end of the fourth turn.
- **It rages, and its only attack is a Reaction on the enemy's turn. The GM has ruled that only the own turn counts.** The Reaction does not extend it. The Rage ends with the barbarian's next turn.
- **Heavy armor; Concentration when the Rage starts; then the barbarian is Stunned; and one that goes on for 10 minutes.** No Rage in Heavy armor. Concentration ends when it starts. Incapacitated, the Rage ends. After 10 minutes it is over.

Must not happen:

- A raging barbarian casts a spell or keeps Concentration
- Rage starts in Heavy armor
- It lasts longer than 10 minutes
- It goes on after a turn in which nothing extended it
- The damage bonus goes to an attack without Strength

Where the text leaves room:

- Whether extending counts only what is done in one's own turn: an Opportunity Attack comes on another turn. **ARC:** Only what the barbarian does on its own turn.

## 16. Sneak Attack

_Player's Handbook, page 129._

- **A level 5 rogue with a dagger, an ally beside the target. Two hits in the same turn; then one on the target's turn.** +3d6 on the first hit, not on the second. On another turn it comes again.
- **Nobody near the target; then with Advantage because the target is Restrained, and a natural 20.** Nothing extra without help. With Advantage it comes, ally or not, and the Critical Hit doubles its dice too.
- **A sword that is not Finesse; a Poisoned rogue; a Stunned ally.** Nothing extra in any of these.

Must not happen:

- It is dealt twice in one turn
- It comes with a weapon that is neither Finesse nor Ranged
- An ally near earns it while the attack has Disadvantage
- It comes without Advantage and without an ally near
- An Incapacitated ally counts

## 17. Troll: Regeneration

_Monster Manual, page 310._

- **A troll drops to 0 by a sword.** It does not die. Its turn starts: 15 Hit Points.
- **It drops to 0, and is burnt before its turn.** It starts its turn at 0 and does not regenerate: it dies.
- **At 60 Hit Points it takes 5 Acid damage. One round later nobody burns it.** No Hit Points on its next turn, 15 on the one after, and never above 94. Burnt in its own turn, it is the turn after that one that brings nothing.

Must not happen:

- It regenerates on the turn after Acid or Fire damage
- Fire switches it off for more than one turn
- The troll dies the moment it drops to 0 Hit Points
- It goes over its Hit Point maximum

Where the text leaves room:

- In which state a troll at 0 Hit Points is until its turn: the book only says it does not die. **ARC:** It is Unconscious.

## 18. Vampire Spawn: Claw and Bite

_Monster Manual, page 315._

- **A claw holds the target. The bite follows, and the save fails.** 1d4 + 3 Piercing and 3d6 Necrotic damage. The maximum drops by the Necrotic part, and the vampire regains as much.
- **The target resists Necrotic damage. The bite rolls 11 Necrotic.** It takes 5 of it, loses 5 from the maximum, and the vampire regains 5.
- **The target makes the save. A Large creature is clawed too.** Nothing from the bite. The Large creature is hurt and not held.
- **It already holds two creatures and claws a third.** The third is hurt and not held. Stunned, it lets go of everybody.

Must not happen:

- It bites somebody who is not willing, Grappled, Incapacitated or Restrained
- The Piercing damage heals it or lowers the maximum
- It holds more than two creatures with its claws
- A Large creature is grappled by a claw

Where the text leaves room:

- The text counts the Necrotic damage taken: with Resistance, the halved amount. **ARC:** The amount after Resistance.

## 19. Beholder: Eye Rays

_Monster Manual, page 36._

- **Multiattack: the d10 shows 3, then 3 again, then 5, then 9.** The second 3 is rolled again. Fear, Enervation and Disintegration, each with its own save and its own end.
- **Sleep Ray on a Humanoid who fails, and on an Undead.** The Humanoid is Unconscious until damage wakes it. The Undead succeeds without rolling.
- **Turn after turn: Charm, Paralyzing, Telekinetic and Petrification Ray on one creature, Death Ray on another.** Charmed until hurt. Paralyzed until a save at the end of its turn. Moved 30 feet and Restrained until the beholder's next turn. Restrained, then Petrified. Dead at 0 Hit Points.
- **Slowing Ray lands. On its turn the target attacks and wants a Bonus Action too.** Half Speed, no Reactions, and an action or a Bonus Action. All of it ends with that turn.

Must not happen:

- The same ray comes twice in one turn
- Sleep Ray works on a Construct or an Undead
- Sleep goes on after damage
- A creature under Enervation Ray regains Hit Points
- Under Slowing Ray a creature takes an action and a Bonus Action

Where the text leaves room:

- Whether the target is chosen before or after the ray is rolled. **ARC:** The ray is rolled first, then its target is chosen.

## 20. Hunter's Mark

_Player's Handbook, page 287._

- **A ranger marks A and hits it, the second time with a natural 20. A friend hits A as well.** +1d6 Force damage for each of the ranger's hits, 2d6 for the Critical Hit, nothing for the friend's.
- **A drops to 0 Hit Points. On the next turn the ranger moves the mark to B.** A Bonus Action and no slot. Not before A has dropped.
- **Cast with a level 1 slot, and with a level 3 slot; then Concentration is broken.** One hour; eight hours. Without Concentration the mark is gone.

Must not happen:

- Somebody else's hits get the extra damage
- The mark moves while its target is still up
- Moving the mark costs a spell slot
- It goes on after Concentration ends

Where the text leaves room:

- Whether the mark can also move on a later turn, not only at once. **ARC:** It may move on any later turn.

## 21. Cloak of Displacement

_Dungeon Master's Guide, page 244._

- **An enemy attacks twice, and hits the second time. Then a round goes by.** Disadvantage until damage lands, then none. From the start of the wearer's next turn it works again.
- **The wearer is Grappled: Speed 0. And somebody wears one without being attuned to it.** No Disadvantage in either case.

Must not happen:

- It still works after its wearer took damage
- It stays off after the wearer's next turn starts
- It works while the wearer's Speed is 0
- It works without attunement
