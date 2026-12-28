<img src="../assets/strip.webp" alt="" width="100%">

<p align="center"><a href="../README.md">Home</a> · <a href="guide.md">Player's guide</a> · <b>Playtest</b> · <a href="limitations.md">Limitations</a> · <a href="coverage.md">Coverage</a> · <a href="how-it-works.md">How it works</a> · <a href="developers/README.md">Developers</a></p>

# Playtest guide

Thank you for trying ARC before it is finished. It has passed its automated tests, and was [tried in a real Foundry](coverage.md#how-far-it-is-tested) on one computer. What that cannot show is a real table: several screens, a slow connection, other modules, and people who do things in an unexpected order. That is what this playtest is for.

## Before you start

- [ ] Play on a **copy of your world**, or make a backup of it. ARC changes sheets, tokens and effects.
- [ ] Foundry VTT 14 and dnd5e 6. The versions we checked against are in the [guide](guide.md#what-it-works-with).
- [ ] Turn off Midi-QOL, DAS Core and Automated Conditions 5e. They want the same clicks.
- [ ] If you can, one GM and at least one player on **separate computers**.
- [ ] Choose a level of automation when ARC asks. **Assisted** is a good start.

## What to try

You do not need to do it all. Ten minutes of any part is useful.

**The basics**

- [ ] A weapon attack that hits, one that misses, one with Advantage
- [ ] A spell with a save and an area over several creatures
- [ ] A Reaction in the middle of someone else's turn: Shield, Parry, an Opportunity Attack
- [ ] Healing, a creature that drops to 0 Hit Points, a death save
- [ ] **Undo** on each of these. Is everything back: Hit Points, slots, uses, conditions, the action?

**Your own characters**

- [ ] The seals beside each item of the sheet. Are they there, and are they right?
- [ ] The features you use every session. Does the card say what you expected?
- [ ] **Why?** on the card. Does the reason make sense?
- [ ] A monster you imported, with an effect that is only in its text

**Several screens**

- [ ] The player attacks while the GM moves a token
- [ ] A question that nobody answers until the time is up
- [ ] A player reloads the page in the middle of an attack

**Movement**

- [ ] Left-click the ground to walk, in a fight and outside it
- [ ] Two tokens that follow a third one, through a door and past each other
- [ ] The right-click menu, and Shift for the attacks
- [ ] A shove into a wall. A jump, a climb, a fall

**ARC – UI, if you use it**

- [ ] The bar with your character: weapon sets, spells, the Custom tab
- [ ] Another window size, and another interface scale
- [ ] The turn order and the party with many creatures

## What we want to hear

| Please report                             | For example                                         |
| ----------------------------------------- | --------------------------------------------------- |
| Something the rules say otherwise         | "Sneak Attack was added twice in one turn"          |
| Something that should happen and does not | "The ghoul hit, but nobody was Paralyzed"           |
| Something that stops or never ends        | "The card stayed open and the turn could not go on" |
| Two screens that disagree                 | "The player saw 12 Hit Points, the GM saw 5"        |
| Something nobody at the table understood  | "We did not know whom the game was waiting for"     |

No need to report what the card already marks as **By hand**, or what is in the [known limitations](limitations.md).

## How to report

1. **Report a bug**, in ARC's settings, in the right-click menu of a creature, or behind the gear of ARC – UI. Do it soon after it happened: the last steps are part of the report, and reloading the page clears them.
2. Say what you did, what happened, and what should have.
3. **Continue on GitHub** opens a page with everything filled in. Nothing is sent before you press the button there.

The names of players, their characters and the world are taken out. While the repository is private you need an invitation to open that page. Without one, or without an account, **Copy** the report and send it to whoever gave you ARC.

For a wrong result on a card, **Copy report** on that card is even better: it has every roll and every reason.

## If something goes badly wrong

- **Undo** on the card first.
- The die with the eye in the token controls switches ARC off at once. dnd5e goes on alone.
- Disabling the module changes nothing on your sheets.
