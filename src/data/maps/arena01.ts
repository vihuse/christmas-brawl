// One character per tile. Every row must have the same length.
//   # rock (solid)   B bush (walkable, hides units)   . floor
//   P player spawn (exactly one)   E enemy spawn (one or more)
export const arena01 = `
#####################
#...................#
#......E.....E......#
#...................#
#...##...BBB...##...#
#...#....BBB....#...#
#...................#
#..BB..#.....#..BB..#
#..BB....###....BB..#
#..BB..#.....#..BB..#
#...................#
#...#....BBB....#...#
#...##...BBB...##...#
#...................#
#.........P.........#
#...................#
#####################
`;
