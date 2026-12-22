## Findings vs. the project spec

| Spec asked for | What the packs have | Used |
|---|---|---|
| KayKit Adventurers with animations | Characters ship without clips. Clips live in shared `Rig_Medium_*.glb` files. | The clips that the manifest names are copied into `public/assets/animations/clips.glb` (`npm run copy-clips`), loaded once and played on every Rig_Medium character (same 23 bone names). |
| Attack and skill animations | KayKit Character Animations 1.1 has `CombatMelee` and `CombatRanged` sets. | See the combat mapping below. |
| Archer: rogue, hooded, crossbow | `Rogue_Hooded.glb`, `crossbow_2handed.gltf`, bolt `arrow_crossbow.gltf`. | 2-handed crossbow on `handslot.r`, to match the 2H ranged clips. |
| Knight with a shield | Knight.glb has no shield mesh; shields are separate props. | `shield_badge_color` on `handslot.l`, `sword_1handed` on `handslot.r`. |
| Skeleton Archer | No archer model. Skeletons: Mage, Minion, Rogue, Warrior. | `Skeleton_Rogue.glb` + `Skeleton_Crossbow` (bolt: `Skeleton_Arrow`, not used: it points down its y axis, `arrow_crossbow` along z). |
| Arena cover and bushes | KayKit Forest Nature Pack 1.0 (bushes, rocks, trees, grass). | `Rock_1_G`, `Rock_1_H` and `Bush_1_F` only, resized to one tile and recoloured in `src/entities/arena.ts`. |
| Kenney Particle Pack | `PNG (Transparent)`, 80 sprites. | 14 sprites in `public/assets/vfx`. |
| Brackeys VFX Bundle | Flipbooks are .tga, predrawn sheets are .png. | Not used yet. |

## Combat clip mapping

| Who | Basic | Skill |
|---|---|---|
| Archer | `Ranged_2H_Shoot` | `Ranged_2H_Aiming` (play once and hold), then `Ranged_2H_Shoot` from 0.3 s |
| Barbarian | `Melee_Dualwield_Attack_Chop` | none, a red glow |
| Healer | `Ranged_Magic_Shoot` | `Ranged_Magic_Raise` from 0.3 s |
| Tank | `Melee_1H_Attack_Slice_Diagonal` | `Melee_Blocking` (loop while the shield is up) |
| Skeleton warrior | `Melee_1H_Attack_Slice_Diagonal` | none |
| Skeleton archer | `Ranged_2H_Shoot` | none |
| Necromancer | `Ranged_Magic_Shoot` | `Ranged_Magic_Raise` |
| Trapper | `Melee_Dualwield_Attack_Stab`, the daggers are out at 0.45 s | `PickUp` |

Slots for future champions (the pack's 1.1 names differ from the older KayKit names):

| Slot | Clip |
|---|---|
| `spellcast_charge` | `Ranged_Magic_Spellcasting` (loop) |
| `2h_spin` | `Melee_2H_Attack_Spin` |
| `throw` | `Throw` |

Notes:
- `Rig_Medium_General.glb` and `Rig_Medium_MovementBasic.glb` are byte-identical in the Adventurers, Skeletons and Character Animations packs.
- Crossbow models point along z but the 2H ranged clips aim the hand's x axis forward, so the manifest mounts crossbows with a 90 degree turn.
- Crossbow users idle with `Melee_2H_Idle` and run with `Running_HoldingRifle`; in `Idle_A` the crossbow goes through the floor.
- In `Ranged_2H_Shoot` the weapon is up at 0.3 s and the recoil starts right after. `Ranged_2H_Shooting` is rapid fire, about 4 shots per loop.
- `Rig_Large_*` files target a different rig and are not used.
- Character GLBs embed their texture atlas, so per-champion tinting can swap the material map.
- three.js GLTFLoader sanitizes node names: `handslot.r` becomes `handslotr`. `findBone()` in `src/assets/loader.ts` handles both.
