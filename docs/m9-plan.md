# M9: the first four champions

**M9.1 is built: Barbarian ("L4k3met0") and Healer ("Judini").** How they work is in [game-rules.md](game-rules.md), their values in
`src/data/champions.ts`. Necromancer and Shadow wait for the user's OK. The ideas are from [roadmap.md](roadmap.md), the numbers are first
guesses to tune by playing.

![From near, and from the game camera](img/m9-lineup.png)

The real models with the game's look, light and camera. Purple, orange, green and black are new colours on the models of the packs.

## Next to the Archer and the Tank
Damage per second is one hit divided by its reload: what they do for a long time if everything hits.

| | HP | Speed | Basic attack | Damage | Range | Reload | Per second | Charged by |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Archer (now) | 160 | 5.0 | bolt | 22 | 11 | 1.1 s | 20 | 4 hits |
| Tank (now) | 290 | 5.3 | sword, 120° | 30 | 3.0 | 0.8 s | 38 | 3 hits |
| Necromancer | 150 | 4.9 | slow bolt from the staff | 18 | 9 | 1.1 s | 16 | 3 hits |
| Healer | 170 | 5.0 | bolt of light from the book | 17 | 9 | 1.1 s | 15 | 4 hits |
| Shadow | 130 | 5.6 | thrown dagger, fast | 17 | 8 | 0.8 s | 21 | 4 hits |
| Barbarian | 240 | 5.5 | two axes, 110° | 26 | 2.7 | 0.75 s | 35 | 4 hits |

All have 3 shots or swings, as now.

## The specials
- **Necromancer, "MissingNo"**: keep the purple hat, as in the lineup. Each special brings 1 skeleton, at most 3, a new one replaces the oldest.
  They stay until killed, die in 1 hit, attack the nearest enemy, and wander near him if nobody is there. Charged by 3 hits.
- **Healer, Healing Circle.** Aimed, up to 7 away, radius 3, for 5 s. Team mates and the Healer get 18 HP per second, enemies lose 14 per second.
- **Shadow**: still open. Idea A: 2 clones that move and throw like a bot, gone in 1 hit. Idea B: 1 clone, and Shadow is invisible for 1.5 s.
- **Barbarian, Frenzy.** 4 s of faster running and attacks: 20% more, 40% while below 50% HP. Only these two levels, and it changes live.
  The second one has a bigger red glow. Damage per hit stays.

## Decisions
Each with what is proposed, if the user has no other wish.
1. **Looks:** Barbarian and Healer built as proposed, the Necromancer keeps the purple hat. Open: The Shadow has the same body and hood as the Archer, in black and with daggers. Proposed: keep.
2. **Skeletons:** decided, see above.
3. **Do hits on skeletons and clones charge a special?** Proposed: no, or three skeletons would fill everybody's.
4. **Do hits by skeletons charge the Necromancer?** Proposed: no, or it would summon without end.
5. **Healer alone:** the circle also heals the Healer, so that it works in duels and free-for-alls. Decided: yes.
6. **Clones:** is a hit on one harmless for who attacks, and are their daggers harmless? Proposed: yes, only a trick.
7. **Frenzy:** decided: live, two levels.
8. **Order:** two steps, each playable. M9.1 Barbarian and Healer, M9.2 Necromancer and Shadow. Decided: yes.

## What has to be built
- **Necromancer and Shadow:** units that are not a place in a team. Today every unit is one, online too, where its number is its place. They do
  not keep a team alive, give no respawn place, do not open boxes, and are not in "Last matches". Needs a new `PROTOCOL`.
- **Clones online:** the server must not tell enemies which one is real, not even in the data.
- **Colours:** `dyes` in the manifest, built with the Healer. The hat of `Skeleton_Mage` is a loose part on the head bone, which
  `mergeCharacter` has to take along, as it does weapons.
- **Bots** play both: the Necromancer stays behind its skeletons.
- **Speed on phones:** every extra unit costs about as much as a player. Eight Necromancers could bring 24 more, so it needs a test on a phone
  in a free-for-all of 8 before M9.2 is done.
