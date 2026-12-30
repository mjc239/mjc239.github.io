export const SITE = {
  title: 'Michael Cole',
  description:
    'Senior machine learning engineer in London. Long-form analysis of darts and other games, worked solutions, and small web apps.',
  url: 'https://mjc239.github.io',
  author: 'Michael Cole',
  role: 'Senior ML Engineer · PhysicsX · London',
  /**
   * GoatCounter site code for privacy-friendly traffic stats, e.g. 'mjc239' for
   * https://mjc239.goatcounter.com. Leave empty to turn analytics off.
   */
  goatcounter: 'mjc239',
  links: {
    github: 'https://github.com/mjc239',
    linkedin: 'https://www.linkedin.com/in/michaeljcole1/',
    twitter: 'https://twitter.com/mikeyjcole',
    thesis: '/assets/PhDThesis.pdf',
  },
};

export const NAV = [
  { label: 'Posts', href: '/posts/' },
  { label: 'Series', href: '/series/' },
  { label: 'Apps', href: '/apps/' },
  { label: 'About', href: '/about/' },
];

export type Series = {
  id: string;
  title: string;
  href: string;
  blurb: string;
  /** Which posts belong: by tag or by slug prefix. */
  tag?: string;
  slugPrefix?: string;
};

export const SERIES: Series[] = [
  {
    id: 'darts',
    title: 'A Data Scientist Plays Darts',
    href: '/darts/',
    blurb: 'Scoring, checkouts, value iteration and surrogates for the solved game of 501.',
    tag: 'darts',
  },
  {
    id: 'aoc23',
    title: 'Advent of Code 2023',
    href: '/aoc23/',
    blurb: 'Worked solutions and discussion for every puzzle in Advent of Code 2023.',
    tag: 'advent',
  },
  {
    id: 'animalcrossing',
    title: 'Animal Crossing Stalk Market',
    href: '/animalcrossing/',
    blurb: 'When is it best to sell turnips? Optimal stopping in Animal Crossing.',
    slugPrefix: 'animal-crossing-turnips',
  },
];

export type App = { name: string; href: string; kind: string; blurb: string; external?: boolean };

export const APPS: App[] = [
  {
    name: 'Darts Aim Advisor',
    href: '/apps/darts/',
    kind: 'solver',
    blurb:
      'Where to aim from any score in 501. Say what you average and what you need, and see the best spot on the board. Play a leg, alone or against an opponent, and it learns your standard as you go.',
  },
  {
    name: 'Yahtzee Advisor',
    href: '/apps/yahtzee/',
    kind: 'solver',
    blurb: 'Optimal-play advice for a real game of Yahtzee: enter each roll and get the best move plus your expected final score.',
  },
  {
    name: 'Elizabeth line departures',
    href: '/apps/elizabeth-line/',
    kind: 'live data',
    blurb: 'A live board of the next direct trains between two stations on the Elizabeth line.',
  },
  {
    name: 'Overhead',
    href: '/apps/overhead/',
    kind: 'live data',
    blurb: 'A live departure-board-style panel showing the aircraft currently passing over West Ealing.',
  },
  {
    name: 'Bird Quiz',
    href: 'https://birdquizapp.com/',
    kind: 'external',
    external: true,
    blurb: 'Learn bird calls through audio quizzes, built from your choice of species with recordings from Xeno-canto.',
  },
];
