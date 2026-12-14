// One character per tile. Every row must have the same length.
//   X wall (solid, indestructible; the whole border must be X)
//   # rock (solid, will be destructible)   B bush (walkable, hides units)   . floor
//   P player spawn (exactly one)   E enemy spawn (one or more)
export const arena01 = `
XXXXXXXXXXXXXXXXXXXXXXX
X.....................X
X......E.......E......X
X.....................X
X...##....BBB....##...X
X...#.....BBB.....#...X
X.....................X
X.BBB..#.......#..BBB.X
X.BBB.............BBB.X
X........##.##........X
X........##.##........X
X.BBB.............BBB.X
X.BBB..#.......#..BBB.X
X.....................X
X...#.....BBB.....#...X
X...##....BBB....##...X
X.....................X
X..........P..........X
X.....................X
XXXXXXXXXXXXXXXXXXXXXXX
`;
