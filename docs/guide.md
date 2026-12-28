<img src="../assets/strip.webp" alt="" width="100%">

<p align="center"><a href="../README.md">Home</a> · <b>Player's guide</b> · <a href="playtest.md">Playtest</a> · <a href="limitations.md">Limitations</a> · <a href="coverage.md">Coverage</a> · <a href="how-it-works.md">How it works</a> · <a href="developers/README.md">Developers</a></p>

# Player's guide

**On this page:** [First steps](#first-steps) · [The card](#the-card) · [The mouse](#the-mouse) · [The course of a fight](#the-course-of-a-fight) · [What ARC watches](#what-arc-watches-in-a-fight) · [Monsters and items](#monsters-and-items) · [Settings](#settings) · [When something goes wrong](#when-something-goes-wrong) · [What it works with](#what-it-works-with)

**The first time**, a window leads you in. Open it again under _Game Settings → ARC – CORE → How to begin_.

<p align="center"><img src="../assets/welcome.jpg" alt="The second step of the welcome: Essentials, Assisted and Full, with what each one does" width="70%"></p>

## First steps

| To                        | Do                                                                         |
| ------------------------- | -------------------------------------------------------------------------- |
| Attack                    | Use the weapon on your sheet, then click the enemy                         |
| See your chances          | Hover an enemy with your token selected                                    |
| Attack, Grapple, Shove    | Right-click the enemy, and hold **Shift**                                  |
| Walk                      | Left-click the ground                                                      |
| Follow, conditions, cover | Right-click a creature                                                     |
| Jump, climb, fly          | Right-click the ground                                                     |
| Dash, Hide, Dodge, Ready  | Right-click the ground → **Actions…**                                      |
| Take something back       | **Undo** on the card                                                       |
| Switch ARC off            | The die with the eye in the token controls. Press it again to switch it on |

Range and Speed limit you only in a fight. Outside one, your token walks up to its target by itself.

**What happens by itself, and what is asked?** ARC does it without a question when the rules leave no choice: Sneak Attack, Hex, weapon masteries, repeated saves. It asks when something is spent: Divine Smite, Shield, Lucky. No answer means no. A spell asks for its slot first, then for its target.

## The card

Each use writes one card in the chat.

- **Why?** lists every reason, and the page of the book it stands on. Under **For the table** are the sentences that ARC does not carry out.
- **Undo** gives everything back: Hit Points, conditions, slots, uses, ammunition and the action. If a part cannot be taken back, the card says so.
- **How long it lasts** stands beside each effect, and what else ends it. "Until someone removes it" means that ARC found no end for it.
- **By hand** marks what ARC read and cannot do.
- **The name** opens the description of the item. The die shows dnd5e's own roll buttons.
- **After a reload** in the middle of a use, the card is marked as interrupted. **Finish** does the damage that was left, **Repeat** does it again at no cost.

While somebody may still answer a spell with Counterspell, the others see only that a spell is being cast.

### The seals on your sheet

<p align="center"><img src="../assets/seals.jpg" alt="A list of features, each with a seal: ARC, auto, passive, partly, manual, sheet or story" width="80%"></p>

| Seal                              | Means                                                           |
| --------------------------------- | --------------------------------------------------------------- |
| **ARC**                           | It has rules of its own, or its text was read                   |
| **auto**                          | Its rolls, damage and effects come from its data                |
| **partly**                        | Most of it. Point at the seal to read which sentences are yours |
| **manual**                        | By hand                                                         |
| **passive**, **sheet**, **story** | Nothing to do in a fight                                        |

A click on a seal opens the rules of the item.

## The mouse

With one of your tokens selected:

<p align="center"><img src="../assets/map.jpg" alt="The way in green, yellow and red, and the right-click menu" width="85%"></p>
<p align="center"><sub>Green: your Speed. Yellow: with a Dash. Red: too far</sub></p>

**Left-click the ground** to walk there, around walls and creatures. In a fight the way is drawn first, and the walk ends where the green does.

**Right-click the ground** for the ways to move: walk, fly, swim, climb, burrow or jump, whatever the sheet has. Also stand up, break free, put out the fire. **Actions…** has Dash, Disengage, Dodge, Hide, Search, Ready and your lights. Beside a door it opens and closes it.

**Right-click a creature** to follow it, examine it, help it, stabilize it, or give it conditions and cover. Hold **Shift** and the attacks appear, in red. Alt+right-click opens Foundry's own buttons.

**When you choose a target:** right-click or Esc cancels, Enter goes with fewer targets, Tab changes the token in a pile, Shift ignores range and walls.

<details>
<summary><b>More about aiming, following, hiding and teleporting</b></summary>

- **Cones and lines** start at the edge of the creature and turn after the mouse.
- **Areas** say how many enemies and allies they catch. When somebody is above or below, Page Up and Page Down change the height.
- **Teleports:** right-click a free square within range. Shift with the click goes anywhere.
- **Following** is for outside a fight. Whoever follows walks behind, around walls, on a square of its own. It ends when you move that token by hand, choose **Stop following**, or a fight begins.
- **Ready: watch a place** covers a doorway with a bow or a thrown weapon. When an enemy walks there it stops, and the attack is offered.
- **A locked door** offers players a key, Thieves' Tools or force. The GM sets the DCs in the window of the wall.
- **Hands:** what needs a free hand looks at what you hold. **Use it anyway** sets that aside.
- **A torch or a lamp** is an effect while it burns. End the effect, and the light goes out.

</details>

## The course of a fight

You choose; ARC decides when each person is asked, and lets the turn pass when everything before it is done.

1. **Begin.** The GM is asked who is surprised: they roll Initiative with Disadvantage. Then everyone rolls. Players settle a tie between their characters, and the GM any other.
2. **Each turn.** What happens at its start comes first: death saves, burning, auras. Then the creature acts.
3. **Next turn.** The last action finishes, then comes the end of the turn, then **Legendary Actions**: the GM chooses one, or **Skip**. Only then does the turn pass.
4. **The end.** When every enemy is down, the GM is asked whether to end the combat.

Is it waiting for something you do not want? Press **Next turn** again, and the GM can pass it anyway. After a reload it goes on where it was. Each question has a switch: _Settings → Rules → The fight_.

## What ARC watches in a fight

Each of these has a switch in the settings.

| What             | How                                                                                                                                                                                     |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Actions**      | Action, Bonus Action, Reaction, each attack of the Attack action or a Multiattack, Light weapons, Action Surge, Haste, Slow. When nothing is left to pay with, it asks whether to go on |
| **Reactions**    | Shield, Counterspell, Parry, Opportunity Attacks: offered to their owner, with a time limit. Shield is offered at every hit, without saying whether it will help                        |
| **Cover**        | From the best corner of the attacker to the corners of the target. A creature in between gives Half Cover. The window of a wall says how much a low wall covers                         |
| **Height**       | Climbing, jumping, falling. Feather Fall and Slow Fall are offered first                                                                                                                |
| **Hiding**       | Out of sight, or behind Three-Quarters or Total Cover from every enemy. Whoever ends its turn in plain view is found                                                                    |
| **Surroundings** | The window of a region says what the place is: underwater, obscured, magical darkness, a hazard. Oil and webs burn. Tick **In sunlight** in the window of a scene when it is day        |
| **0 Hit Points** | Characters fall Unconscious and make death saves. A monster is dead, also when its Hit Points are typed to 0                                                                            |
| **Ethereal**     | Who is on the Ethereal Plane affects only others who are there. It goes through walls, and players do not see it                                                                        |

## Monsters and items

- **Monsters do what their English text says**: the save after a hit, the condition and whom it can catch, the escape DC, auras, Regeneration, a burst when they die.
- **Multiattack** makes all its attacks, one after the other, on the target you choose. When that one falls it asks for the next. With a choice of attacks, it asks which.
- **Eye Rays** and the like are rolled first. Then you choose the target of the ray that came up.
- **Whom you summon is yours to play.** The creature belongs to the players of its summoner.
- **Magic items** work while they are equipped and attuned.
- **Two paladins near you?** Only one Aura of Protection counts. When they differ you are asked which one. Right-click yourself to change it.

## Settings

**Game Settings → ARC – CORE → Open settings**, or the sliders button in the token controls.

| Level          | ARC does                                                                     | You do                                |
| -------------- | ---------------------------------------------------------------------------- | ------------------------------------- |
| **Essentials** | Rolls, damage, effects, Reactions                                            | Actions, movement and everything else |
| **Assisted**   | Also counts actions and movement, cover, Opportunity Attacks and death saves | Roll your own saves                   |
| **Full**       | Everything, and asks as little as possible                                   | Choose                                |

The GM can change the level at any moment. Every switch can still be set by itself.

- **Search** looks through every page. **Only what I changed** shows what differs from the level.
- **Spells and features** has a switch for each one. Switched off, the item keeps its own rolls and effects.
- **House rules** are all off at first: Flanking, tables for critical hits and for a natural 1, time that goes by outside combat.
- **The lock** makes the GM's choice count for the whole table.
- **Export and Import** carry the settings to another world. Players open the same window and see their own choices.

## When something goes wrong

1. **Undo** on the card.
2. **Report a bug**, in the right-click menu of a creature or in the settings. It opens a page on GitHub with everything filled in and the names of people taken out. Nothing is sent before you press the button there.
3. The die with the eye in the token controls switches ARC off at once. dnd5e goes on alone.

**World check**, in the settings, looks for leftovers of other automation modules. It repairs only what you tick, after a backup.

## What it works with

|                              |                                                                             |
| ---------------------------- | --------------------------------------------------------------------------- |
| **Foundry VTT**              | 14. Checked against 14.371. Version 13 does not work                        |
| **dnd5e**                    | 6.0 or later. Checked against 6.1.2                                         |
| **Other modules**            | None needed. [ARC – UI](https://github.com/DK4SE/arc-ui) adds an action bar |
| **Do not use together with** | Midi-QOL, DAS Core, Automated Conditions 5e: they do the same work          |
| **DAE**                      | Can be active. What its effects do by macro is not in ARC's Undo            |
| **Language**                 | English. Monsters are read in English only                                  |

Other modules have not been tried one by one: that is part of the [playtest](playtest.md).
