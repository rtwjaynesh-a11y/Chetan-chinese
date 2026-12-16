import { useEffect, useMemo, useState } from 'react'
import { RESTAURANT } from './menu.js'

// ---------- DATABASE (Supabase) ----------
// These two values are PUBLIC and safe in the browser. The real protection
// is the security rules (RLS) inside the database.
const SB_URL = (import.meta.env.VITE_SUPABASE_URL || '').replace(/\/$/, '')
const SB_KEY = import.meta.env.VITE_SUPABASE_KEY || ''

async function sb(path, options = {}) {
  if (!SB_URL || !SB_KEY) throw new Error('Supabase settings are missing in Vercel.')
  const res = await fetch(`${SB_URL}/rest/v1/${path}`, {
    ...options,
    headers: { apikey: SB_KEY, 'Content-Type': 'application/json', ...(options.headers || {}) },
  })
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new Error((data && data.message) || 'Something went wrong. Please try again.')
  return data
}

async function loadMenu() {
  const [cats, prods, sets] = await Promise.all([
    sb('categories?select=*&order=sort_order'),
    sb('products?select=*&order=sort_order'),
    sb('restaurant_settings?select=*&id=eq.1'),
  ])
  return {
    categories: cats,
    dishes: prods.map((p) => ({
      id: p.id, category: p.category_id, name: p.name, blurb: p.blurb,
      full: p.price_full, half: p.price_half, available: p.available,
    })),
    settings: sets[0] || {},
  }
}

// ---------- CART ----------
// The cart stores only dish id, size and quantity. Prices always come from the menu.
const CART_KEY = 'dragon-chinese-cart-v1'

function loadCart() {
  try {
    const saved = JSON.parse(localStorage.getItem(CART_KEY) || '[]')
    return saved.filter(
      (l) => typeof l.id === 'string' && (l.size === 'full' || l.size === 'half') &&
        Number.isInteger(l.qty) && l.qty >= 1 && l.qty <= 50
    )
  } catch {
    return []
  }
}

const priceOf = (dishes, line) => dishes.find((d) => d.id === line.id)[line.size]
const subtotalOf = (dishes, cart) => cart.reduce((s, l) => s + priceOf(dishes, l) * l.qty, 0)
const countOf = (cart) => cart.reduce((s, l) => s + l.qty, 0)

function formatHour(h) {
  const suffix = h >= 12 && h < 24 ? 'PM' : 'AM'
  return `${((h + 11) % 12) + 1} ${suffix}`
}

// ---------- SCREEN PARTS ----------
function Header({ open }) {
  return (
    <header className="sticky top-0 z-20 border-b border-gold/20 bg-ink/95 backdrop-blur">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-full border border-gold bg-lacquer font-display text-xl text-gold" aria-hidden="true">龍</div>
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

function Hero({ open, opens, closes }) {
  return (
    <section className="relative overflow-hidden bg-gradient-to-b from-lacquer via-[#4a0a0e] to-ink">
      <div className="mx-auto grid max-w-5xl items-center gap-6 px-4 py-12 md:grid-cols-[1.2fr_1fr] md:py-20">
        <div>
          <h1 className="font-display text-4xl leading-tight text-paper md:text-6xl">Hot from the wok, straight to your table</h1>
          <p className="mt-4 max-w-md text-lg text-paper/80">Noodles, Manchurian and soup, cooked fresh. Choose Full or Half and pay only for what you eat.</p>
          <a href="#menu" className="mt-6 inline-block rounded-full bg-gold px-7 py-3 font-bold text-ink transition hover:bg-[#e8bf68] focus:outline-none focus-visible:ring-4 focus-visible:ring-gold/50">See the menu</a>
          <p className="mt-4 text-sm text-paper/60">{open ? 'We are cooking' : 'We are closed right now'} · {formatHour(opens)} to {formatHour(closes)}</p>
        </div>
        <div className="seal-in mx-auto flex h-48 w-48 items-center justify-center rounded-full border-4 border-gold bg-crimson shadow-[0_0_60px_rgba(212,166,74,0.25)] md:h-64 md:w-64" aria-hidden="true">
          <span className="font-display text-8xl text-gold md:text-9xl">龍</span>
        </div>
      </div>
    </section>
  )
}

function DishCard({ dish, symbol, onAdd }) {
  const [size, setSize] = useState('full')
  const price = size === 'full' ? dish.full : dish.half
  return (
    <article className={`rounded-2xl border border-gold/25 bg-[#1d1210] p-5 ${dish.available ? '' : 'opacity-60'}`}>
      <div className="flex items-start gap-4">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-lacquer font-display text-3xl text-gold" aria-hidden="true">{symbol}</div>
        <div className="min-w-0">
          <h3 className="font-display text-xl text-paper">{dish.name}</h3>
          <p className="mt-1 text-sm text-paper/70">{dish.blurb}</p>
        </div>
      </div>
      <div className="mt-4 flex items-center justify-between gap-3">
        <div role="radiogroup" aria-label={`Size for ${dish.name}`} className="flex rounded-full border border-gold/40 p-1">
          {['full', 'half'].map((s) => (
            <button key={s} role="radio" aria-checked={size === s} onClick={() => setSize(s)}
              className={`rounded-full px-4 py-1.5 text-sm font-bold capitalize transition focus:outline-none focus-visible:ring-2 focus-visible:ring-gold ${size === s ? 'bg-gold text-ink' : 'text-paper/80'}`}>{s}</button>
          ))}
        </div>
        <div className="font-display text-2xl text-gold">₹{price}</div>
      </div>
      <button onClick={() => onAdd(dish.id, size)} disabled={!dish.available}
        className="mt-4 w-full rounded-full bg-crimson py-3 font-bold text-paper transition hover:bg-[#c9202a] focus:outline-none focus-visible:ring-4 focus-visible:ring-gold/50 disabled:cursor-not-allowed disabled:bg-paper/10 disabled:text-paper/40">
        {dish.available ? `Add ${size} to cart · ₹${price}` : 'Out of stock'}
      </button>
    </article>
  )
}

function Menu({ menu, status, error, onRetry, onAdd }) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState('all')
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return menu.dishes.filter((d) => (active === 'all' || d.category === active) && (!q || d.name.toLowerCase().includes(q)))
  }, [menu, query, active])

  return (
    <section id="menu" className="mx-auto max-w-5xl scroll-mt-16 px-4 py-12">
      <h2 className="font-display text-3xl text-gold">Our menu</h2>
      {status === 'loading' && <p className="mt-6 text-paper/70">Loading the menu…</p>}
      {status === 'error' && (
        <div className="mt-6 rounded-2xl border border-red-400/40 bg-red-950/30 p-4">
          <p className="text-red-200">The menu could not be loaded. {error}</p>
          <button onClick={onRetry} className="mt-3 rounded-full bg-gold px-5 py-2 font-bold text-ink">Try again</button>
        </div>
      )}
      {status === 'ready' && (
        <>
          <label className="mt-5 block">
            <span className="sr-only">Search dishes</span>
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search for a dish"
              className="w-full rounded-full border border-gold/30 bg-[#1d1210] px-5 py-3 text-paper placeholder:text-paper/40 focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/40" />
          </label>
          <div className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-2">
            {[{ id: 'all', name: 'All' }, ...menu.categories].map((c) => (
              <button key={c.id} onClick={() => setActive(c.id)}
                className={`shrink-0 rounded-full border px-4 py-2 text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-gold ${active === c.id ? 'border-gold bg-gold text-ink' : 'border-gold/40 text-paper/80'}`}>{c.name}</button>
            ))}
          </div>
          {shown.length === 0 ? (
            <p className="mt-10 text-paper/70">No dishes match your search. Try a different word or choose All.</p>
          ) : (
            <div className="mt-6 grid gap-4 md:grid-cols-2">
              {shown.map((d) => (
                <DishCard key={d.id} dish={d} symbol={menu.categories.find((c) => c.id === d.category)?.symbol} onAdd={onAdd} />
              ))}
            </div>
          )}
        </>
      )}
    </section>
  )
}

function Footer({ settings }) {
  return (
    <footer className="border-t border-gold/20 bg-[#0c0605]">
      <div className="mx-auto max-w-5xl px-4 py-10">
        <h2 className="font-display text-2xl text-gold">Find us</h2>
        <p className="mt-3 text-paper/80">{settings.address || RESTAURANT.address}</p>
        <p className="mt-1 text-paper/80">Call: {settings.phone || RESTAURANT.phone}</p>
        <p className="mt-8 text-sm text-paper/40">© {new Date().getFullYear()} {RESTAURANT.name}</p>
      </div>
    </footer>
  )
}

function CartBar({ dishes, cart, onOpen }) {
  if (cart.length === 0) return null
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 p-3">
      <button onClick={onOpen} className="mx-auto flex w-full max-w-5xl items-center justify-between rounded-full bg-gold px-6 py-4 font-bold text-ink shadow-xl focus:outline-none focus-visible:ring-4 focus-visible:ring-paper/60">
        <span>View cart · {countOf(cart)} {countOf(cart) === 1 ? 'item' : 'items'}</span>
        <span>₹{subtotalOf(dishes, cart)}</span>
      </button>
    </div>
  )
}

const inputCls = 'w-full rounded-xl border border-gold/30 bg-ink px-4 py-3 text-paper placeholder:text-paper/40 focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/40'

function Checkout({ dishes, cart, settings, onBack, onDone }) {
  const [type, setType] = useState('dine_in')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [table, setTable] = useState('')
  const [address, setAddress] = useState('')
  const [landmark, setLandmark] = useState('')
  const [pay, setPay] = useState('cash')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const subtotal = subtotalOf(dishes, cart)
  const delivery = type === 'delivery' ? settings.delivery_charge || 0 : 0

  async function submit() {
    setError('')
    if (name.trim().length < 2) return setError('Please enter your name.')
    if (!/^[6-9][0-9]{9}$/.test(phone)) return setError('Please enter a valid 10-digit mobile number.')
    if (type === 'dine_in' && !table.trim()) return setError('Please enter your table number.')
    if (type === 'delivery' && address.trim().length < 10) return setError('Please enter your full delivery address.')
    setBusy(true)
    try {
      const result = await sb('rpc/place_order', {
        method: 'POST',
        body: JSON.stringify({
          p_order_type: type, p_name: name, p_phone: phone,
          p_table_no: table, p_address: address, p_landmark: landmark,
          p_payment_method: pay,
          p_items: cart.map((l) => ({ id: l.id, size: l.size, qty: l.qty })),
        }),
      })
      onDone(result)
    } catch (e) {
      setError(e.message)
      setBusy(false)
    }
  }

  const typeBtn = (id, label) => (
    <button key={id} onClick={() => setType(id)} aria-pressed={type === id}
      className={`rounded-full border px-3 py-2 text-sm font-semibold ${type === id ? 'border-gold bg-gold text-ink' : 'border-gold/40 text-paper/80'}`}>{label}</button>
  )

  return (
    <div>
      <button onClick={onBack} className="text-sm font-semibold text-gold">← Back to cart</button>
      <h2 className="mt-3 font-display text-2xl text-gold">Your details</h2>

      <div className="mt-4 grid grid-cols-3 gap-2">
        {typeBtn('dine_in', 'Dine-in')}{typeBtn('takeaway', 'Takeaway')}{typeBtn('delivery', 'Delivery')}
      </div>

      <div className="mt-4 space-y-3">
        <input className={inputCls} placeholder="Your name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
        <input className={inputCls} placeholder="Mobile number (10 digits)" inputMode="numeric" value={phone} maxLength={10} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))} />
        {type === 'dine_in' && <input className={inputCls} placeholder="Table number" value={table} maxLength={10} onChange={(e) => setTable(e.target.value)} />}
        {type === 'delivery' && (
          <>
            <textarea className={inputCls} rows={3} placeholder="Full delivery address" value={address} maxLength={300} onChange={(e) => setAddress(e.target.value)} />
            <input className={inputCls} placeholder="Landmark (optional)" value={landmark} maxLength={120} onChange={(e) => setLandmark(e.target.value)} />
          </>
        )}
      </div>

      <h3 className="mt-5 font-semibold text-paper">Payment</h3>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {[['cash', 'Cash'], ['upi', 'UPI']].map(([id, label]) => (
          <button key={id} onClick={() => setPay(id)} aria-pressed={pay === id}
            className={`rounded-full border px-3 py-2 text-sm font-semibold ${pay === id ? 'border-gold bg-gold text-ink' : 'border-gold/40 text-paper/80'}`}>{label}</button>
        ))}
      </div>
      <p className="mt-2 text-sm text-paper/60">
        {pay === 'cash' ? 'Pay in cash at the counter or on delivery.' : 'Pay by UPI at the restaurant. Staff will confirm your payment. The online UPI QR comes in a later step.'}
      </p>

      <div className="mt-5 space-y-1 border-t border-gold/30 pt-4">
        <div className="flex justify-between text-paper/80"><span>Subtotal</span><span>₹{subtotal}</span></div>
        {type === 'delivery' && <div className="flex justify-between text-paper/80"><span>Delivery charge</span><span>₹{delivery}</span></div>}
        <div className="flex justify-between text-lg font-semibold"><span>Total</span><span className="font-display text-2xl text-gold">₹{subtotal + delivery}</span></div>
      </div>
      <p className="mt-1 text-xs text-paper/50">The final total is confirmed by our system when you place the order.</p>

      {error && <p role="alert" className="mt-3 rounded-xl bg-red-950/50 p-3 text-sm text-red-200">{error}</p>}
      <button onClick={submit} disabled={busy}
        className="mt-4 w-full rounded-full bg-gold py-4 font-bold text-ink disabled:opacity-60">{busy ? 'Placing order…' : 'Place order'}</button>
    </div>
  )
}

function CartDrawer({ dishes, cart, settings, onChangeQty, onRemove, onClear, onOrdered, onClose }) {
  const [step, setStep] = useState('cart')
  const [placed, setPlaced] = useState(null)
  const accepting = settings.accepting_orders !== false
  const subtotal = subtotalOf(dishes, cart)
  const minOrder = settings.min_order || 0

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/70" onClick={onClose}>
      <div role="dialog" aria-label="Your cart" className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border-t border-gold/40 bg-[#1d1210] p-5" onClick={(e) => e.stopPropagation()}>
        {placed ? (
          <div className="py-6 text-center">
            <div className="font-display text-3xl text-gold">Order placed!</div>
            <p className="mt-3 text-paper/80">Your order number is</p>
            <div className="font-display text-5xl text-paper">#{placed.order_no}</div>
            <p className="mt-3 text-paper/80">Total to pay: <span className="font-bold text-gold">₹{placed.total}</span></p>
            <p className="mt-2 text-sm text-paper/60">Please keep this number. Live order tracking comes in a later step.</p>
            <button onClick={onClose} className="mt-6 rounded-full bg-gold px-8 py-3 font-bold text-ink">Done</button>
          </div>
        ) : step === 'checkout' ? (
          <Checkout dishes={dishes} cart={cart} settings={settings} onBack={() => setStep('cart')}
            onDone={(r) => { setPlaced(r); onOrdered() }} />
        ) : (
          <>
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
                    const dish = dishes.find((d) => d.id === line.id)
                    return (
                      <li key={line.id + line.size} className="py-4">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="font-semibold text-paper">{dish.name}</div>
                            <div className="text-sm capitalize text-paper/60">{line.size} · ₹{priceOf(dishes, line)} each</div>
                          </div>
                          <div className="font-display text-lg text-gold">₹{priceOf(dishes, line) * line.qty}</div>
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
                  <span className="font-display text-2xl text-gold">₹{subtotal}</span>
                </div>
                {!accepting && <p className="mt-3 rounded-xl bg-red-950/50 p-3 text-sm text-red-200">The restaurant is not taking orders right now.</p>}
                {accepting && subtotal < minOrder && <p className="mt-3 text-sm text-paper/70">Minimum order is ₹{minOrder}.</p>}
                <button onClick={() => setStep('checkout')} disabled={!accepting || subtotal < minOrder}
                  className="mt-4 w-full rounded-full bg-gold py-4 font-bold text-ink disabled:opacity-50">Continue to order</button>
                <button onClick={onClear} className="mt-4 text-sm font-semibold text-paper/70 underline">Empty the cart</button>
              </>
            )}
          </>
        )}
      </div>
    </div>
  )
}

export default function App() {
  const [menu, setMenu] = useState({ categories: [], dishes: [], settings: {} })
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [cart, setCart] = useState(loadCart)
  const [cartOpen, setCartOpen] = useState(false)

  function fetchMenu() {
    setStatus('loading')
    loadMenu()
      .then((m) => { setMenu(m); setStatus('ready') })
      .catch((e) => { setError(e.message); setStatus('error') })
  }
  useEffect(fetchMenu, [])

  useEffect(() => {
    try { localStorage.setItem(CART_KEY, JSON.stringify(cart)) } catch { /* storage may be blocked */ }
  }, [cart])

  // Only keep cart lines whose dish still exists and is available.
  const validCart = useMemo(
    () => (status === 'ready' ? cart.filter((l) => menu.dishes.some((d) => d.id === l.id && d.available)) : []),
    [cart, menu, status]
  )

  const s = menu.settings
  const opens = s.opens_at ?? RESTAURANT.opensAt
  const closes = s.closes_at ?? RESTAURANT.closesAt
  const hour = new Date().getHours()
  const open = s.accepting_orders !== false && hour >= opens && hour < closes

  function addToCart(id, size) {
    setCart((prev) => {
      const found = prev.find((l) => l.id === id && l.size === size)
      if (found) return prev.map((l) => (l === found ? { ...l, qty: Math.min(l.qty + 1, 50) } : l))
      return [...prev, { id, size, qty: 1 }]
    })
  }
  function changeQty(line, delta) {
    setCart((prev) => prev
      .map((l) => (l.id === line.id && l.size === line.size ? { ...l, qty: Math.min(l.qty + delta, 50) } : l))
      .filter((l) => l.qty > 0))
  }
  const removeLine = (line) => setCart((prev) => prev.filter((l) => !(l.id === line.id && l.size === line.size)))

  return (
    <>
      <Header open={open} />
      <main>
        <Hero open={open} opens={opens} closes={closes} />
        <Menu menu={menu} status={status} error={error} onRetry={fetchMenu} onAdd={addToCart} />
      </main>
      <div className={validCart.length ? 'pb-24' : ''}><Footer settings={s} /></div>
      <CartBar dishes={menu.dishes} cart={validCart} onOpen={() => setCartOpen(true)} />
      {cartOpen && (
        <CartDrawer dishes={menu.dishes} cart={validCart} settings={s}
          onChangeQty={changeQty} onRemove={removeLine} onClear={() => setCart([])}
          onOrdered={() => setCart([])} onClose={() => setCartOpen(false)} />
      )}
    </>
  )
}
