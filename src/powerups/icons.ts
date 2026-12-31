// One picture per power-up, 16 x 16 pixels. It is recognized out of the corner of the eye while typing, so each one is a
// solid shape with an outline of its own, and shapes that are close never share a color. Pictures only, never words, so
// they can't be taken for something to type.
import type { Picture } from '../render/picture';
import type { PowerUpId } from './types';

export const ICON_SIZE = 16;

/**
 * One letter per color; '.' is empty. More colors than the game's own palette: only here, to tell them apart. Deeper than
 * they look on screen: the glow brightens big solid shapes, and would wash out light colors and faint details.
 */
const COLORS: Picture['colors'] = {
  W: '#d9d9d9', // white
  R: '#e0281f', // red
  O: '#e87400', // orange
  Y: '#d9a800', // yellow
  G: '#23a045', // green
  D: '#053315', // dark green
  B: '#1f5fe0', // blue
  A: '#0f2f8a', // dark blue
  C: '#35b8e0', // ice
  P: '#6a2be0', // purple
  E: '#a39f92', // bone
  M: '#e8408f', // pink
  N: '#9c4a14', // rock
  S: '#3a1804', // crater
  K: '#0b0614', // black
};

const icon = (drawing: string): Picture => ({ pixels: drawing.trim().split('\n').map((line) => line.trim()), colors: COLORS });

export const ICONS: Record<PowerUpId, Picture> = {
  // A rocket, going up.
  rocket: icon(`
    .......RR.......
    ......RRRR......
    .....RRRRRR.....
    .....WWWWWW.....
    ....WWWBBWWW....
    ....WWBBBBWW....
    ....WWBBBBWW....
    ....WWWBBWWW....
    ....WWWWWWWW....
    ..RRWWWWWWWWRR..
    .RRRWWWWWWWWRRR.
    RRRRWWWWWWWWRRRR
    RRR..WWWWWW..RRR
    RR...YYYYYY...RR
    ......YYYY......
    .......OO.......
  `),
  // Two arrows that swap places.
  scramble: icon(`
    ...........O....
    ...........OO...
    WWW.....OOOOOO..
    WWWW...OOOOOOOO.
    WWWWW.OOOOOOOO..
    ...WW.OOO..OO...
    ...WWWOO...O....
    ....WOOO........
    ....OOOW........
    ...OOWWW...W....
    ..OOO.WW...WW...
    OOOOO.WWWWWWWW..
    OOOO...WWWWWWWW.
    OOO.....WWWWWW..
    ...........WW...
    ...........W....
  `),
  // A skull upside down, the color of bone: Hack's is green and the right way up.
  flip: icon(`
    ....E.EEEE.E....
    ...EE.EEEE.EE...
    ...EE.EEEE.EE...
    ...EE.EEEE.EE...
    ................
    ...EEEEEEEEEE...
    ..EEEEE..EEEEE..
    .EEEEEE..EEEEEE.
    .E....EEEE....E.
    EE.....EE.....EE
    EE.....EE.....EE
    EE.....EE.....EE
    EEE...EEEE...EEE
    EEEEEEEEEEEEEEEE
    .EEEEEEEEEEEEEE.
    ...EEEEEEEEEE...
  `),
  // A squid: the animal that squirts ink.
  ink: icon(`
    .......PP.......
    ......PPPP......
    .....PPPPPP.....
    ...PPPPPPPPPP...
    ..PPPPPPPPPPPP..
    .PPPPPPPPPPPPPP.
    ...PPPPPPPPPP...
    ..PWWWPPPPWWWP..
    ..WWWWWPPWWWWW..
    ..WWKKWPPWKKWW..
    ..WWKKWPPWKKWW..
    ..PWWWPPPPWWWP..
    ..PPPPPPPPPPPP..
    .PP.PP.PP.PP.PP.
    PP..PP.PP.PP..PP
    P...P..PP..P...P
  `),
  // A skull.
  hack: icon(`
    ...GGGGGGGGGG...
    ..GGGGGGGGGGGG..
    .GGGGGGGGGGGGGG.
    .GGGGGGGGGGGGGG.
    .GG....GG....GG.
    .GG....GG....GG.
    .GG....GG....GG.
    .GGG..GGGG..GGG.
    .GGGGGG..GGGGGG.
    ..GGGGG..GGGGG..
    ...GGGGGGGGGG...
    ................
    ...GG.GGGG.GG...
    ...GG.GGGG.GG...
    ...GG.GGGG.GG...
    ....G.GGGG.G....
  `),
  // A turtle's shell.
  shell: icon(`
    .....DDDDDD.....
    ...DDGGGGGGDD...
    ..DGGGGGGGGGGD..
    .DGGGDDDDDDGGGD.
    .DGGDGGGGGGDGGD.
    DGGDGGGGGGGGDGGD
    DDDDGGGGGGGGDDDD
    DGGDGGGGGGGGDGGD
    DGGGDGGGGGGDGGGD
    DGGGGDDDDDDGGGGD
    DGGGDGGGGGGDGGGD
    WWWWWWWWWWWWWWWW
    WWWWWWWWWWWWWWWW
    .WWWWWWWWWWWWWW.
    ..YYYYYYYYYYYY..
    ...YYYYYYYYYY...
  `),
  // A shield.
  shield: icon(`
    .......WW.......
    .WWWWWWWWWWWWWW.
    .WWWWWWWWWWWWWW.
    .WWBBBBBAAAAAWW.
    .WWBBBBBAAAAAWW.
    .WWBBBBBAAAAAWW.
    .WWBBBBBAAAAAWW.
    .WWBBBBBAAAAAWW.
    .WWBBBBBAAAAAWW.
    .WWBBBBBAAAAAWW.
    ..WWBBBBAAAAWW..
    ..WWBBBBAAAAWW..
    ...WWBBBAAAWW...
    ....WWBBAAWW....
    .....WWWWWW.....
    .......WW.......
  `),
  // A snowflake.
  freeze: icon(`
    .......CC.......
    .....C.CC.C.....
    .CC..CCCCCC..CC.
    .CCC..CCCC..CCC.
    ..CCC..CC..CCC..
    .CCCCC.CC.CCCCC.
    .....CCCCCC.....
    CCCCCCCWWCCCCCCC
    CCCCCCCWWCCCCCCC
    .....CCCCCC.....
    .CCCCC.CC.CCCCC.
    ..CCC..CC..CCC..
    .CCC..CCCC..CCC.
    .CC..CCCCCC..CC.
    .....C.CC.C.....
    .......CC.......
  `),
  // Three bullets side by side.
  triple: icon(`
    .......RR.......
    ......RRRR......
    ......RRRR......
    .RR..RRRRRR..RR.
    RRRR.RRRRRR.RRRR
    RRRR.YYYYYY.RRRR
    RRRR.YYYYYY.RRRR
    YYYY.YYYYYY.YYYY
    YYYY.YYYYYY.YYYY
    YYYY.YYYYYY.YYYY
    YYYY.YYYYYY.YYYY
    YYYY.YYYYYY.YYYY
    YYYY........YYYY
    YYYY.YYYYYY.YYYY
    .....YYYYYY.....
    YYYY........YYYY
  `),
  // A rock on fire, falling.
  giant: icon(`
    .........R...R..
    .......RR..RR..R
    ......RO.RRO.RR.
    ....RROORROORR..
    ...ROOOOOOORR..R
    ..NNNNNOOOORRRR.
    .NNNNNNNNOOOOR..
    NNNSSNNNNNOOR..R
    NNNSSNNNNNNORRR.
    NNNNNNNSNNNOOR..
    NNNNNNNNNNNOR...
    NNSNNNNSSNNR....
    NNNNNNNSSNN.....
    .NNNSNNNNN......
    ..NNNNNNN.......
    ....NNN.........
  `),
  // The birth of the universe: a white flash, and a galaxy spinning out of it.
  bigbang: icon(`
    ....BBB.........
    .W.BBB..........
    ...BPP...PPPBBW.
    ...PP...MMPPPBB.
    ...PM..MMM.....B
    ...PM.WWWW......
    ...MMWWWWWWM....
    B...MWWWWWWMMP..
    BP...WWWWWW.MPP.
    BPPM.WWWWWW..PP.
    .BPPMMWWWWM..PB.
    ..PPMM...MM..PBB
    ........MMP..BB.
    .......PPP...B..
    ..W...PPPP...W..
    ....BBBBB.......
  `),
  // An arrow that turns back.
  return: icon(`
    ....MM..........
    ...MMM..........
    ..MMMM..........
    .MMMMMMMMMMM....
    MMMMMMMMMMMMMM..
    MMMMMMMMMMMMMMM.
    .MMMMMMMMMMMMMM.
    ..MMMM.....MMMMM
    ...MMM......MMMM
    ....MM......MMMM
    ...........MMMMM
    ..MMMMMMMMMMMMM.
    ..MMMMMMMMMMMMM.
    ..MMMMMMMMMMMM..
    ..MMMMMMMMMM....
    ................
  `),
  // A heart with a plus.
  extralife: icon(`
    ................
    ..RRRR....RRRR..
    .RRRRRR..RRRRRR.
    RRRRRRRRRRRRRRRR
    RRRRRRRWWRRRRRRR
    RRRRRRRWWRRRRRRR
    RRRRRRRWWRRRRRRR
    RRRRWWWWWWWWRRRR
    RRRRWWWWWWWWRRRR
    .RRRRRRWWRRRRRR.
    ..RRRRRWWRRRRR..
    ...RRRRWWRRRR...
    ....RRRRRRRR....
    .....RRRRRR.....
    ......RRRR......
    .......RR.......
  `),
};
