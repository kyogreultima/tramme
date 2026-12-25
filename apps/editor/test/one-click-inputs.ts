// What the one-click tests give the recipes and dressings (plans C1, E4): the four frames and the
// texts every piece is tried with, and what each recipe takes its text in.

export const FORMATS: [number, number][] = [[1920, 1080], [1080, 1080], [1080, 1350], [1080, 1920]];
export const TEXTS = {
  word: 'Tramme',
  twelve: 'A short film about making things move with care and good taste',
  long: 'Pneumonoultramicroscopicsilicovolcanoconi',
  lines: 'First line\nSecond line here\nThird',
};
export type Make = (text: string) => Record<string, unknown>;
// what each recipe takes its text in (the rest at its defaults)
export const RECIPES: Record<string, Make> = {
  'kinetic-title': (x) => ({ text: x }),
  'bar-chart': (x) => ({ data: [x.split(/\s+/)[0], 'Two', x, 'Four'].map((l, i) => `${l.replace(/[:,\n]/g, ' ')}: ${i * 10 + 5}`).join(', '), title: x.replace(/[,:]/g, ' ') }),
  stat: (x) => ({ value: '42 %', label: x }),
  quote: (x) => ({ text: x, author: x.split(/\s+/)[0] }),
  list: (x) => ({ items: [x, 'Two', 'Three'].map((l) => l.replace(/[,\n]/g, ' ')).join(', '), title: x.replace(/,/g, ' ') }),
  timeline: (x) => ({ data: ['2020', '2022', '2024'].map((y, i) => `${y}: ${(i === 1 ? x : 'Fact').replace(/[,:\n]/g, ' ')}`).join(', '), title: x.replace(/[,:]/g, ' ') }),
  'logo-reveal': (x) => ({ name: x, logo: 'logo' }),
};
export const DRESSINGS: Record<string, Make> = {
  title: (x) => ({ text: x, subtitle: x }),
  keyword: (x) => ({ text: x }),
  'lower-third': (x) => ({ text: x, subtitle: x }),
  'end-card': (x) => ({ text: x }),
};

