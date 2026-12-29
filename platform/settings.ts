// Everything someone else would change to make this their own: name, colors, material, cities and rules.
// Weights are published figures, not our own measurements. See docs/weights.md.

export type Size = 'small' | 'medium' | 'large'
export type Material = {
  key: string // what a device sends. Lowercase letters, numbers and underscores.
  name: string
  plural: string
  lead: boolean // true if it counts toward a pickup
  mixed?: boolean // true for "one of the lead kinds, but the camera can't tell which". People counting by hand are never asked for it.
  retired?: boolean
  grams: Record<Size, [number, number]> // lightest and heaviest weight for one item
}

const everySize = (low: number, high: number): Record<Size, [number, number]> => ({
  small: [low, high], medium: [low, high], large: [low, high],
})

export const settings = {
  name: 'Bin sensing',
  operator: 'WSTED',
  // The material this copy is about, as it reads in a sentence.
  words: { one: 'mailer', many: 'mailers' },
  // Light and dark value for each color.
  colors: {
    background: ['#fafafa', '#0a0a0b'],
    surface: ['#ffffff', '#141517'],
    ink: ['#0a0a0b', '#fafafa'],
    muted: ['#626262', '#a3a3a3'],
    line: ['#d9d9d9', '#444444'],
    accent: ['#0022ff', '#8ea0ff'],
    accentFill: ['#0022ff', '#0022ff'],
    onAccent: ['#ffffff', '#ffffff'],
  } as Record<string, [string, string]>,
  // The real camera's model, and what each thing it knows is logged as. null is outlined on screen but never logged.
  // It found 51 of 83 test photos with a mailer but can't tell paper from plastic, so both count as one kind.
  // Once a model can, change the first two to 'paper_mailer' and 'plastic_mailer'.
  camera: { model: 'mailer-spotter-2b', logs: { 'paper mailer': 'mailer', 'plastic mailer': 'mailer', 'plastic bag': 'plastic_bag', box: null } as Record<string, string | null> },
  // The starting list. After the first run, the operator changes it on the Materials screen.
  materials: [
    { key: 'plastic_mailer', name: 'Plastic mailer', plural: 'Plastic mailers', lead: true, grams: everySize(15, 25) },
    { key: 'paper_mailer', name: 'Paper mailer', plural: 'Paper mailers', lead: true, grams: everySize(34, 71) },
    { key: 'mailer', name: 'Mailer, paper or plastic', plural: 'Mailers, paper or plastic', lead: true, mixed: true, grams: everySize(15, 71) },
    { key: 'plastic_bag', name: 'Plastic bag', plural: 'Plastic bags', lead: false, grams: everySize(5.2, 6.2) },
  ] as Material[],
  cities: {
    nyc: {
      name: 'New York City',
      timezone: 'America/New_York',
      reportFor: 'the building and its hauler',
      note: 'New York City collects most apartment recycling itself, so the city only ever receives totals for a whole area.',
    },
    atl: {
      name: 'Atlanta',
      timezone: 'America/New_York',
      reportFor: 'the building’s private hauler',
      note: 'Atlanta apartment buildings mostly hire a private hauler. This estimate does not replace the tonnage an owner reports to the city.',
    },
  } as Record<string, { name: string; timezone: string; reportFor: string; note: string }>,
  // Who the screens are for, and what each sees first. Change a line here to lead with another screen.
  audiences: {
    operator: { home: '/buildings' }, // or '/stops', '/supply'
    hauler: { home: '/stops' }, // or '/buildings'
    staff: { home: '/buildings' }, // staff with one building go straight to its report
  },
  // The what-if on the Supply screen. Only a material with a price is given a value.
  supply: {
    setAside: 50, // percent of what the camera sees that staff would really set aside. A guess.
    mostBuildings: 100, mostEach: 600,
    prices: { plastic_mailer: [0.045, 0.1319] } as Record<string, [number, number]>, // dollars a pound, as baled plastic film
    priceNote: 'what baled plastic film sold for in September 2026, 4.5¢ to 13.19¢ a pound. Labels and small lots may lower it, and the worst grade sells below zero',
  },
  rules: {
    stopWeightLb: 20, // an example that no hauler has confirmed
    largeGap: 0.1, // share of the month with no view of the bin
    quietHours: 24, // a device silent for this long is flagged
    recountAbove: 0.1, // two hand counts further apart than this are counted again
    passWithin: 0.2, // the camera must land this close to the hand count
    checkDays: 7, // a hand count nobody finishes is dropped after this
    enoughItems: 50, // fewer items than this can't settle accuracy
    lateDays: 45, // how late a line can arrive
    keepLinesDays: 90, // item lines are deleted after this. Must be at least lateDays + checkDays + 31, so nothing is worked out again from lines that are gone.
    deleteWithinDays: 30, // after a building withdraws
    undoHours: 24, // a tap or pickup can be undone for this long
    cityMinBuildings: 5,
    cityMaxShare: 0.5,
  },
}
