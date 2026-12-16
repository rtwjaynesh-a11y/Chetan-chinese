// MENU DATA - prices are in rupees. These are the exact prices from the brief.
// Later, this list will come from the Supabase database and the admin will edit it.

export const RESTAURANT = {
  name: 'Dragon Chinese',
  phone: '+91 00000 00000',      // TODO: replace with the real number
  address: 'Add the restaurant address here', // TODO: replace
  // Temporary opening hours (24-hour clock). Admin will control this later.
  opensAt: 11,
  closesAt: 23,
}

export const CATEGORIES = [
  { id: 'hakka-noodles', name: 'Hakka Noodles', symbol: '麺' },
  { id: 'manchurian', name: 'Manchurian', symbol: '丸' },
  { id: 'manchurian-rice', name: 'Manchurian Rice', symbol: '飯' },
  { id: 'manchow-soup', name: 'Manchow Soup', symbol: '湯' },
]

export const DISHES = [
  {
    id: 'hakka-noodles',
    category: 'hakka-noodles',
    name: 'Hakka Noodles',
    blurb: 'Wok-tossed noodles with crisp vegetables and soy.',
    full: 80,
    half: 50,
    available: true,
  },
  {
    id: 'manchurian',
    category: 'manchurian',
    name: 'Manchurian',
    blurb: 'Crisp vegetable balls in a hot, garlicky sauce.',
    full: 100,
    half: 50,
    available: true,
  },
  {
    id: 'manchurian-rice',
    category: 'manchurian-rice',
    name: 'Manchurian Rice',
    blurb: 'Fried rice served with spicy Manchurian gravy.',
    full: 80,
    half: 50,
    available: true,
  },
  {
    id: 'manchow-soup',
    category: 'manchow-soup',
    name: 'Manchow Soup',
    blurb: 'Hot and peppery soup topped with crunchy noodles.',
    full: 70,
    half: 40,
    available: true,
  },
]
