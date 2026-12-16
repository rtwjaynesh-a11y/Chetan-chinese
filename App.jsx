import { useMemo, useState } from 'react'
import { RESTAURANT, CATEGORIES, DISHES } from './menu.js'

function isOpenNow() {
  const hour = new Date().getHours()
  return hour >= RESTAURANT.opensAt && hour < RESTAURANT.closesAt
}

function formatHour(h) {
  const suffix = h >= 12 ? 'PM' : 'AM'
  return `${((h + 11) % 12) + 1} ${suffix}`
}

function Header({ open }) {
  return (
    <header className="sticky top-0 z-20 border-b border-gold/20 bg-ink/95 backdrop-blur">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-full border border-gold bg-lacquer font-display text-xl text-gold" aria-hidden="true">
            龍
          </div>
          <span className="font-display text-xl text-gold">{RESTAURANT.name}</span>
        </div>
        <div className={`flex items-center gap-2 rounded-full px-3 py-1 text-sm font-semibold ${open ? 'bg-emerald-900/60 text-emerald-300' : 'bg-crimson/30 text-red-300'}`}>
          <span className={`h-2 w-2 rounded-full ${open ? 'bg-emerald-400' : 'bg-red-400'}`} />
          {open ? 'Open now' : 'Closed'}
        </div>
      </div>
    </header>
  )
}

function Hero({ open }) {
  return (
    <section className="relative overflow-hidden bg-gradient-to-b from-lacquer via-[#4a0a0e] to-ink">
      <div className="mx-auto grid max-w-5xl items-center gap-6 px-4 py-12 md:grid-cols-[1.2fr_1fr] md:py-20">
        <div>
          <h1 className="font-display text-4xl leading-tight text-paper md:text-6xl">
            Hot from the wok, straight to your table
          </h1>
          <p className="mt-4 max-w-md text-lg text-paper/80">
            Noodles, Manchurian and soup, cooked fresh. Choose Full or Half and pay only for what you eat.
          </p>
          <a href="#menu" className="mt-6 inline-block rounded-full bg-gold px-7 py-3 font-bold text-ink transition hover:bg-[#e8bf68] focus:outline-none focus-visible:ring-4 focus-visible:ring-gold/50">
            See the menu
          </a>
          <p className="mt-4 text-sm text-paper/60">
            {open ? 'We are cooking' : 'We are closed right now'} · {formatHour(RESTAURANT.opensAt)} to {formatHour(RESTAURANT.closesAt)}
          </p>
        </div>
        <div className="seal-in mx-auto flex h-48 w-48 items-center justify-center rounded-full border-4 border-gold bg-crimson shadow-[0_0_60px_rgba(212,166,74,0.25)] md:h-64 md:w-64" aria-hidden="true">
          <span className="font-display text-8xl text-gold md:text-9xl">龍</span>
        </div>
      </div>
    </section>
  )
}

function DishCard({ dish }) {
  const [size, setSize] = useState('full')
  const price = size === 'full' ? dish.full : dish.half
  const category = CATEGORIES.find((c) => c.id === dish.category)

  return (
    <article className={`rounded-2xl border border-gold/25 bg-[#1d1210] p-5 ${dish.available ? '' : 'opacity-60'}`}>
      <div className="flex items-start gap-4">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-lacquer font-display text-3xl text-gold" aria-hidden="true">
          {category?.symbol}
        </div>
        <div className="min-w-0">
          <h3 className="font-display text-xl text-paper">{dish.name}</h3>
          <p className="mt-1 text-sm text-paper/70">{dish.blurb}</p>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between gap-3">
        <div role="radiogroup" aria-label={`Size for ${dish.name}`} className="flex rounded-full border border-gold/40 p-1">
          {['full', 'half'].map((s) => (
            <button
              key={s}
              role="radio"
              aria-checked={size === s}
              onClick={() => setSize(s)}
              className={`rounded-full px-4 py-1.5 text-sm font-bold capitalize transition focus:outline-none focus-visible:ring-2 focus-visible:ring-gold ${size === s ? 'bg-gold text-ink' : 'text-paper/80'}`}
            >
              {s}
            </button>
          ))}
        </div>
        <div className="text-right">
          <div className="font-display text-2xl text-gold">₹{price}</div>
          {!dish.available && <div className="text-xs font-semibold text-red-300">Out of stock</div>}
        </div>
      </div>
    </article>
  )
}

function Menu() {
  const [query, setQuery] = useState('')
  const [activeCategory, setActiveCategory] = useState('all')

  const visibleDishes = useMemo(() => {
    const q = query.trim().toLowerCase()
    return DISHES.filter((d) => {
      const matchesCategory = activeCategory === 'all' || d.category === activeCategory
      const matchesSearch = !q || d.name.toLowerCase().includes(q)
      return matchesCategory && matchesSearch
    })
  }, [query, activeCategory])

  return (
    <section id="menu" className="mx-auto max-w-5xl scroll-mt-16 px-4 py-12">
      <h2 className="font-display text-3xl text-gold">Our menu</h2>

      <label className="mt-5 block">
        <span className="sr-only">Search dishes</span>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search for a dish"
          className="w-full rounded-full border border-gold/30 bg-[#1d1210] px-5 py-3 text-paper placeholder:text-paper/40 focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/40"
        />
      </label>

      <div className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-2">
        {[{ id: 'all', name: 'All' }, ...CATEGORIES].map((c) => (
          <button
            key={c.id}
            onClick={() => setActiveCategory(c.id)}
            className={`shrink-0 rounded-full border px-4 py-2 text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-gold ${activeCategory === c.id ? 'border-gold bg-gold text-ink' : 'border-gold/40 text-paper/80'}`}
          >
            {c.name}
          </button>
        ))}
      </div>

      {visibleDishes.length === 0 ? (
        <p className="mt-10 text-paper/70">No dishes match your search. Try a different word or choose All.</p>
      ) : (
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {visibleDishes.map((d) => (
            <DishCard key={d.id} dish={d} />
          ))}
        </div>
      )}
    </section>
  )
}

function Footer() {
  return (
    <footer className="border-t border-gold/20 bg-[#0c0605]">
      <div className="mx-auto max-w-5xl px-4 py-10">
        <h2 className="font-display text-2xl text-gold">Find us</h2>
        <p className="mt-3 text-paper/80">{RESTAURANT.address}</p>
        <p className="mt-1 text-paper/80">Call: {RESTAURANT.phone}</p>
        <p className="mt-1 text-paper/80">Open daily, {formatHour(RESTAURANT.opensAt)} to {formatHour(RESTAURANT.closesAt)}</p>
        <p className="mt-8 text-sm text-paper/40">© {new Date().getFullYear()} {RESTAURANT.name}</p>
      </div>
    </footer>
  )
}

export default function App() {
  const open = isOpenNow()
  return (
    <>
      <Header open={open} />
      <main>
        <Hero open={open} />
        <Menu />
      </main>
      <Footer />
    </>
  )
}
