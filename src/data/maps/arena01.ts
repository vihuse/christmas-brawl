// One character per tile. Every row must have the same length.
//   X wall (solid, indestructible; the whole border must be X)
//   # rock (solid, can break)   B bush (walkable, hides units, can break)   . floor
//   o place where a box may stand; floor without one
//   1 to 9 spawn tile of that team, one per member. Teams 1 and 2 are required.
// Up to 4 teams start in the corners, with up to 3 members; 5 to 8 only exist in a free-for-all.
export const arena01 = `
XXXXXXXXXXXXXXXXXXXXXXX
X.....................X
X.3..3..3..5..2..2..2.X
X.....................X
X...##....BBB....##...X
X.o.#.....BBB.....#.o.X
X.......o.....o.......X
X.BBB..#...o...#..BBB.X
X.BBB.o.........o.BBB.X
X.7......##.##........X
X........##.##......8.X
X.BBB.o.........o.BBB.X
X.BBB..#...o...#..BBB.X
X.......o.....o.......X
X.o.#.....BBB.....#.o.X
X...##....BBB....##...X
X.....................X
X.1..1..1..6..4..4..4.X
X.....................X
XXXXXXXXXXXXXXXXXXXXXXX
`;
