import { useEffect, useMemo, useState } from 'react'
import { RESTAURANT, CATEGORIES, DISHES } from './menu.js'


// ---------- CART LOGIC ----------
// The cart stores ONLY dish id, size and quantity. Prices are always looked up
// from the menu, so a saved or edited cart can never change a price.
const CART_KEY = 'dragon-chinese-cart-v1'

function loadCart() {
  try {
    const saved = JSON.parse(localStorage.getItem(CART_KEY) || '[]')
    return saved.filter(
      (l) =>
        DISHES.some((d) => d.id === l.id) &&
        (l.size === 'full' || l.size === 'half') &&
        Number.isInteger(l.qty) && l.qty >= 1 && l.qty <= 50
    )
  } catch {
    return []
  }
}

function priceOf(line) {
  const dish = DISHES.find((d) => d.id === line.id)
  return dish[line.size]
}

function cartSubtotal(cart) {
  return cart.reduce((sum, l) => sum + priceOf(l) * l.qty, 0)
}

function cartCount(cart) {
  return cart.reduce((sum, l) => sum + l.qty, 0)
}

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

function DishCard({ dish, onAdd }) {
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

      <button
        onClick={() => onAdd(dish.id, size)}
        disabled={!dish.available}
        className="mt-4 w-full rounded-full bg-crimson py-3 font-bold text-paper transition hover:bg-[#c9202a] focus:outline-none focus-visible:ring-4 focus-visible:ring-gold/50 disabled:cursor-not-allowed disabled:bg-paper/10 disabled:text-paper/40"
      >
        {dish.available ? `Add ${size} to cart · ₹${price}` : 'Out of stock'}
      </button>
    </article>
  )
}

function Menu({ onAdd }) {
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
            <DishCard key={d.id} dish={d} onAdd={onAdd} />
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


function CartBar({ cart, onOpen }) {
  if (cart.length === 0) return null
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 p-3">
      <button
        onClick={onOpen}
        className="mx-auto flex w-full max-w-5xl items-center justify-between rounded-full bg-gold px-6 py-4 font-bold text-ink shadow-xl focus:outline-none focus-visible:ring-4 focus-visible:ring-paper/60"
      >
        <span>View cart · {cartCount(cart)} {cartCount(cart) === 1 ? 'item' : 'items'}</span>
        <span>₹{cartSubtotal(cart)}</span>
      </button>
    </div>
  )
}

function CartDrawer({ cart, onChangeQty, onRemove, onClear, onClose }) {
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/70" onClick={onClose}>
      <div
        role="dialog"
        aria-label="Your cart"
        className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border-t border-gold/40 bg-[#1d1210] p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl text-gold">Your cart</h2>
          <button onClick={onClose} className="rounded-full border border-gold/40 px-4 py-1.5 text-sm font-semibold">Close</button>
        </div>

        {cart.length === 0 ? (
          <p className="mt-8 pb-6 text-paper/70">Your cart is empty. Pick a dish from the menu to start.</p>
        ) : (
          <>
            <ul className="mt-4 divide-y divide-gold/15">
              {cart.map((line) => {
                const dish = DISHES.find((d) => d.id === line.id)
                return (
                  <li key={line.id + line.size} className="py-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="font-semibold text-paper">{dish.name}</div>
                        <div className="text-sm capitalize text-paper/60">{line.size} · ₹{priceOf(line)} each</div>
                      </div>
                      <div className="font-display text-lg text-gold">₹{priceOf(line) * line.qty}</div>
                    </div>
                    <div className="mt-3 flex items-center justify-between">
                      <div className="flex items-center gap-3 rounded-full border border-gold/40 px-2 py-1">
                        <button aria-label={`Decrease ${dish.name}`} onClick={() => onChangeQty(line, -1)} className="h-8 w-8 rounded-full text-xl font-bold text-gold">−</button>
                        <span className="min-w-6 text-center font-bold">{line.qty}</span>
                        <button aria-label={`Increase ${dish.name}`} onClick={() => onChangeQty(line, 1)} className="h-8 w-8 rounded-full text-xl font-bold text-gold">+</button>
                      </div>
                      <button onClick={() => onRemove(line)} className="text-sm font-semibold text-red-300">Remove</button>
                    </div>
                  </li>
                )
              })}
            </ul>

            <div className="mt-2 flex items-center justify-between border-t border-gold/30 pt-4 text-lg">
              <span className="font-semibold">Subtotal</span>
              <span className="font-display text-2xl text-gold">₹{cartSubtotal(cart)}</span>
            </div>
            <p className="mt-2 text-sm text-paper/60">Delivery charge, offers and checkout are coming in the next steps.</p>
            <button onClick={onClear} className="mt-4 text-sm font-semibold text-paper/70 underline">Empty the cart</button>
          </>
        )}
      </div>
    </div>
  )
}

export default function App() {
  const open = isOpenNow()
  const [cart, setCart] = useState(loadCart)
  const [cartOpen, setCartOpen] = useState(false)

  useEffect(() => {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(cart))
    } catch {
      // Storage can be blocked (private mode). The cart still works until the page closes.
    }
  }, [cart])

  function addToCart(id, size) {
    setCart((prev) => {
      const found = prev.find((l) => l.id === id && l.size === size)
      if (found) {
        return prev.map((l) => (l === found ? { ...l, qty: Math.min(l.qty + 1, 50) } : l))
      }
      return [...prev, { id, size, qty: 1 }]
    })
  }

  function changeQty(line, delta) {
    setCart((prev) =>
      prev
        .map((l) => (l.id === line.id && l.size === line.size ? { ...l, qty: Math.min(l.qty + delta, 50) } : l))
        .filter((l) => l.qty > 0)
    )
  }

  function removeLine(line) {
    setCart((prev) => prev.filter((l) => !(l.id === line.id && l.size === line.size)))
  }

  return (
    <>
      <Header open={open} />
      <main>
        <Hero open={open} />
        <Menu onAdd={addToCart} />
      </main>
      <div className={cart.length ? 'pb-24' : ''}>
        <Footer />
      </div>
      <CartBar cart={cart} onOpen={() => setCartOpen(true)} />
      {cartOpen && (
        <CartDrawer
          cart={cart}
          onChangeQty={changeQty}
          onRemove={removeLine}
          onClear={() => setCart([])}
          onClose={() => setCartOpen(false)}
        />
      )}
    </>
  )
}
