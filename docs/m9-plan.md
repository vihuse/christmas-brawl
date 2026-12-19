# M9: the first four champions

**A proposal. Nothing is built until the user says OK.** The ideas are from [roadmap.md](roadmap.md), the numbers are first
guesses to tune by playing.

![From near, and from the game camera](img/m9-lineup.png)

The real models with the game's look, light and camera. Purple, orange, green and black are new colours on the models of the packs.

## Next to the Archer and the Tank
Damage per second is one hit divided by its reload: what they do for a long time if everything hits.

| | HP | Speed | Basic attack | Damage | Range | Reload | Per second | Charged by |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Archer (now) | 160 | 5.0 | bolt | 22 | 11 | 1.1 s | 20 | 4 hits |
| Tank (now) | 290 | 5.3 | sword, 120° | 30 | 3.0 | 0.8 s | 38 | 3 hits |
| Necromancer | 150 | 4.9 | slow bolt from the staff | 18 | 9 | 1.1 s | 16 | 5 hits |
| Healer | 170 | 5.0 | bolt of light from the book | 17 | 9 | 1.1 s | 15 | 4 hits |
| Shadow | 130 | 5.6 | thrown dagger, fast | 17 | 8 | 0.8 s | 21 | 4 hits |
| Barbarian | 240 | 5.5 | two axes, 110° | 26 | 2.7 | 0.75 s | 35 | 4 hits |

All have 3 shots or swings, as now.

## The specials
- **Necromancer, Skeletons.** Three skeletons come out of the ground around it. 50 HP each, 12 per hit, one hit per second, speed 5.4,
  gone after 10 s. Never more than 3: using it again replaces the old ones.
- **Healer, Healing Circle.** Aimed, up to 7 away, radius 3, for 5 s. Team mates and the Healer get 18 HP per second, enemies lose 14 per second.
- **Shadow, Clones.** Two clones for 4 s that enemies cannot tell from the real one. They run on by themselves and throw daggers that do no damage.
  One hit and a clone is gone.
- **Barbarian, Frenzy.** 4 s of faster running and attacks: 20% more with full HP, up to 60% more with 25% HP or less. It grows while the
  Barbarian loses HP.

## Decisions
Each with what is proposed, if the user has no other wish.
1. **Looks:** are all four OK? The Shadow has the same body and hood as the Archer, in black and with daggers. Proposed: keep.
2. **Skeletons:** do they hunt the nearest enemy by themselves, or stay with the Necromancer? Proposed: hunt within about 10 units, else follow.
3. **Do hits on skeletons and clones charge a special?** Proposed: no, or three skeletons would fill everybody's.
4. **Do hits by skeletons charge the Necromancer?** Proposed: no, or it would summon without end.
5. **Healer alone:** the circle also heals the Healer, so that it works in duels and free-for-alls. Proposed: yes.
6. **Clones:** is a hit on one harmless for who attacks, and are their daggers harmless? Proposed: yes, only a trick.
7. **Frenzy:** does it grow live while HP drops, or is it fixed at the start? Proposed: live.
8. **Order:** two steps, each playable. M9.1 Barbarian and Healer, M9.2 Necromancer and Shadow. Proposed: yes, see below.

## What has to be built
- **Barbarian:** almost nothing new. `frenzy` exists; its amount has to follow the HP.
- **Healer:** an effect `area`. `Area` in `src/sim/arena.ts` does damage once; this one lasts and tells friends from enemies.
- **Necromancer and Shadow:** units that are not a place in a team. Today every unit is one, online too, where its number is its place. They do
  not keep a team alive, give no respawn place, do not open boxes, and are not in "Last matches". Needs a new `PROTOCOL`.
- **Clones online:** the server must not tell enemies which one is real, not even in the data.
- **Colours:** the manifest gets a list of colours to change per character. The hat of `Skeleton_Mage` is a loose part on the head bone, which
  `mergeCharacter` has to take along, as it does weapons.
- **Healer's head** comes from `Rogue.glb`, the body from `Mage.glb`: two pictures that must become one.
- **Bots** play all of them: the Healer heals who is low, the Necromancer stays behind its skeletons, the Barbarian uses frenzy to go in.
- **Speed on phones:** every extra unit costs about as much as a player. Eight Necromancers could bring 24 more, so it needs a test on a phone
  in a free-for-all of 8 before M9.2 is done.
