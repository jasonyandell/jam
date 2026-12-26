// What is already playing when a new room opens.
export const starter = [
  { id: 'drums', title: 'Drums', code: `stack(
  s("bd ~ ~ bd ~ ~ bd ~"),
  s("~ cp ~ cp"),
  s("hh*8").gain("1 .4 .7 .4 1 .4 .7 .5")
)` },
  { id: 'bass', title: 'Bass', code: `note("<[a1 ~ a1 ~ ~ a1 c2 ~] [f1 ~ f1 ~ ~ f1 g1 ~]>").s("bass")` },
  { id: 'glow', title: 'Glow', kind: 'look', code: `osc(9, 0.04, () => 0.9 + hit('cp') * 0.6)
  .kaleid(5)
  .modulate(noise(2.2, 0.12), () => 0.12 + hit('bd') * 0.25)
  .rotate(() => bar() * 0.12)
  .color(0.75, 0.35, () => 0.9 + hit('bass') * 0.5)
  .scale(() => 1 + hit('bd') * 0.18)
  .out()` },
];
