import { useEffect, useMemo, useRef, useState } from 'react'
import { RESTAURANT } from './menu.js'

// ---------- DATABASE (Supabase) ----------
// These two values are PUBLIC and safe in the browser. The real protection
// is the security rules (RLS) inside the database.
const SB_URL = (import.meta.env.VITE_SUPABASE_URL || '').replace(/\/$/, '')
const SB_KEY = import.meta.env.VITE_SUPABASE_KEY || ''

async function sb(path, options = {}, token) {
  if (!SB_URL || !SB_KEY) throw new Error('Supabase settings are missing in Vercel.')
  const res = await fetch(`${SB_URL}/rest/v1/${path}`, {
    ...options,
    headers: { apikey: SB_KEY, 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(options.headers || {}) },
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

function Shop() {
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

// =====================================================================
// ADMIN PANEL  (open the site with #admin at the end of the address)
// Only users listed in the "admins" table can read or change orders.
// =====================================================================
const ADMIN_KEY = 'dragon-admin-session-v1'

async function authCall(path, body) {
  const res = await fetch(`${SB_URL}/auth/v1/${path}`, {
    method: 'POST',
    headers: { apikey: SB_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const d = await res.json().catch(() => null)
  if (!res.ok) throw new Error((d && (d.msg || d.error_description || d.message)) || 'Login failed.')
  return d
}

function saveSession(d) {
  const s = { access: d.access_token, refresh: d.refresh_token, exp: Date.now() + (d.expires_in - 60) * 1000 }
  localStorage.setItem(ADMIN_KEY, JSON.stringify(s))
  return s
}

async function adminToken() {
  const s = JSON.parse(localStorage.getItem(ADMIN_KEY) || 'null')
  if (!s) throw new Error('Please log in again.')
  if (Date.now() < s.exp) return s.access
  const d = await authCall('token?grant_type=refresh_token', { refresh_token: s.refresh })
  return saveSession(d).access
}

async function adb(path, options = {}) {
  return sb(path, options, await adminToken())
}

const patch = (path, body) => adb(path, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(body) })

const TYPE_LABEL = { dine_in: 'Dine-in', takeaway: 'Takeaway', delivery: 'Delivery' }
const STATUS_LABEL = { placed: 'New', accepted: 'Accepted', preparing: 'Preparing', ready: 'Ready', completed: 'Completed', rejected: 'Rejected', cancelled: 'Cancelled' }
const NEXT = {
  placed: [['Accept', 'accepted'], ['Reject', 'rejected']],
  accepted: [['Start preparing', 'preparing'], ['Cancel', 'cancelled']],
  preparing: [['Mark ready', 'ready'], ['Cancel', 'cancelled']],
  ready: [['Complete', 'completed']],
}
const ACTIVE = ['placed', 'accepted', 'preparing', 'ready']

function AdminLogin({ onLoggedIn }) {
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  async function go() {
    setBusy(true); setErr('')
    try {
      saveSession(await authCall('token?grant_type=password', { email: email.trim(), password: pw }))
      onLoggedIn()
    } catch (e) { setErr(e.message); setBusy(false) }
  }
  return (
    <div className="mx-auto max-w-sm px-4 py-16">
      <h1 className="font-display text-3xl text-gold">Admin login</h1>
      <div className="mt-6 space-y-3">
        <input className={inputCls} type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input className={inputCls} type="password" placeholder="Password" value={pw} onChange={(e) => setPw(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go()} />
      </div>
      {err && <p role="alert" className="mt-3 rounded-xl bg-red-950/50 p-3 text-sm text-red-200">{err}</p>}
      <button onClick={go} disabled={busy} className="mt-4 w-full rounded-full bg-gold py-3 font-bold text-ink disabled:opacity-60">{busy ? 'Logging in…' : 'Log in'}</button>
    </div>
  )
}

function OrderCard({ o, onStatus, onPaid }) {
  const time = new Date(o.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
  const isNew = o.status === 'placed'
  return (
    <article className={`rounded-2xl border p-4 ${isNew ? 'border-gold bg-[#2a1810]' : 'border-gold/25 bg-[#1d1210]'}`}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="font-display text-2xl text-gold">#{o.order_no}</div>
          <div className="text-sm text-paper/60">{time} · {TYPE_LABEL[o.order_type]}{o.table_no ? ` · Table ${o.table_no}` : ''}</div>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-bold ${isNew ? 'bg-gold text-ink' : 'bg-paper/10 text-paper'}`}>{STATUS_LABEL[o.status]}</span>
      </div>
      <div className="mt-3 text-paper">
        {o.customer_name} · <a className="text-gold underline" href={`tel:${o.customer_phone}`}>{o.customer_phone}</a>
      </div>
      {o.address && <div className="mt-1 text-sm text-paper/80">{o.address}{o.landmark ? ` (Landmark: ${o.landmark})` : ''}</div>}
      <ul className="mt-3 space-y-1 border-t border-gold/20 pt-3 text-sm">
        {(o.order_items || []).map((i) => (
          <li key={i.id} className="flex justify-between"><span>{i.qty} × {i.product_name} <span className="capitalize text-paper/60">({i.size})</span></span><span>₹{i.line_total}</span></li>
        ))}
      </ul>
      <div className="mt-3 flex items-center justify-between border-t border-gold/20 pt-3">
        <div className="text-sm">
          <span className="uppercase text-paper/70">{o.payment_method}</span> ·{' '}
          <span className={o.payment_status === 'paid' ? 'font-bold text-emerald-300' : 'font-bold text-red-300'}>{o.payment_status === 'paid' ? 'Paid' : 'Not paid'}</span>
        </div>
        <div className="font-display text-xl text-gold">₹{o.total}</div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {(NEXT[o.status] || []).map(([label, to]) => (
          <button key={to} onClick={() => onStatus(o, to, label)}
            className={`rounded-full px-4 py-2 text-sm font-bold ${to === 'rejected' || to === 'cancelled' ? 'border border-red-400/60 text-red-300' : 'bg-gold text-ink'}`}>{label}</button>
        ))}
        {o.payment_status === 'unpaid' && ACTIVE.concat('completed').includes(o.status) && (
          <button onClick={() => onPaid(o)} className="rounded-full border border-emerald-400/60 px-4 py-2 text-sm font-bold text-emerald-300">Mark paid</button>
        )}
      </div>
    </article>
  )
}

function Toggle({ on, onChange, label }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
      className={`relative h-7 w-12 shrink-0 rounded-full transition ${on ? 'bg-emerald-500' : 'bg-paper/20'}`}>
      <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white transition-all ${on ? 'left-5' : 'left-0.5'}`} />
    </button>
  )
}

function Admin() {
  const [phase, setPhase] = useState('checking') // checking | login | denied | ready
  const [tab, setTab] = useState('orders')
  const [filter, setFilter] = useState('active')
  const [orders, setOrders] = useState([])
  const [menu, setMenu] = useState(null)
  const [error, setError] = useState('')
  const [sound, setSound] = useState(false)
  const seen = useRef(null)
  const audio = useRef(null)

  async function checkAdmin() {
    setPhase('checking')
    try {
      const ok = await adb('rpc/is_admin', { method: 'POST', body: '{}' })
      setPhase(ok === true ? 'ready' : 'denied')
    } catch {
      localStorage.removeItem(ADMIN_KEY)
      setPhase('login')
    }
  }
  useEffect(() => {
    if (localStorage.getItem(ADMIN_KEY)) checkAdmin()
    else setPhase('login')
  }, [])

  function beep() {
    const ctx = audio.current
    if (!ctx) return
    ;[0, 0.3, 0.6].forEach((t) => {
      const o = ctx.createOscillator(); const g = ctx.createGain()
      o.frequency.value = 880; o.connect(g); g.connect(ctx.destination)
      g.gain.value = 0.25
      o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.18)
    })
  }

  async function refresh() {
    try {
      const rows = await adb('orders?select=*,order_items(*)&order=created_at.desc&limit=60')
      const freshNew = rows.some((o) => o.status === 'placed' && seen.current && !seen.current.has(o.id))
      seen.current = new Set(rows.map((o) => o.id))
      if (freshNew) beep()
      setOrders(rows); setError('')
    } catch (e) { setError(e.message) }
  }
  useEffect(() => {
    if (phase !== 'ready') return
    refresh()
    const t = setInterval(refresh, 10000)
    return () => clearInterval(t)
  }, [phase])

  async function loadShop() {
    try { setMenu(await loadMenu()) } catch (e) { setError(e.message) }
  }
  useEffect(() => { if (phase === 'ready' && tab === 'shop') loadShop() }, [phase, tab])

  function enableSound() {
    const C = window.AudioContext || window.webkitAudioContext
    if (!C) return
    audio.current = audio.current || new C()
    audio.current.resume()
    setSound(true); beep()
  }

  async function changeStatus(o, to, label) {
    if ((to === 'rejected' || to === 'cancelled') && !window.confirm(`${label} order #${o.order_no}?`)) return
    try { await patch(`orders?id=eq.${o.id}`, { status: to }); refresh() } catch (e) { setError(e.message) }
  }
  async function markPaid(o) {
    if (!window.confirm(`Confirm you have received ₹${o.total} for order #${o.order_no}?`)) return
    try { await patch(`orders?id=eq.${o.id}`, { payment_status: 'paid' }); refresh() } catch (e) { setError(e.message) }
  }
  async function setAccepting(v) {
    try { await patch('restaurant_settings?id=eq.1', { accepting_orders: v }); loadShop() } catch (e) { setError(e.message) }
  }
  async function setAvailable(d, v) {
    try { await patch(`products?id=eq.${d.id}`, { available: v }); loadShop() } catch (e) { setError(e.message) }
  }
  function logout() { localStorage.removeItem(ADMIN_KEY); setPhase('login'); setOrders([]); seen.current = null }

  if (phase === 'checking') return <p className="p-8 text-paper/70">Checking…</p>
  if (phase === 'login') return <AdminLogin onLoggedIn={checkAdmin} />
  if (phase === 'denied') {
    return (
      <div className="mx-auto max-w-sm px-4 py-16">
        <p className="rounded-xl bg-red-950/50 p-4 text-red-200">This account is not an admin account.</p>
        <button onClick={logout} className="mt-4 rounded-full border border-gold/40 px-5 py-2 font-semibold">Log out</button>
      </div>
    )
  }

  const shown = orders.filter((o) => (filter === 'active' ? ACTIVE.includes(o.status) : !ACTIVE.includes(o.status)))
  const newCount = orders.filter((o) => o.status === 'placed').length
  const tabBtn = (id, label) => (
    <button onClick={() => setTab(id)} className={`rounded-full px-4 py-2 text-sm font-bold ${tab === id ? 'bg-gold text-ink' : 'border border-gold/40 text-paper/80'}`}>{label}</button>
  )

  return (
    <div className="mx-auto max-w-2xl px-4 py-6">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl text-gold">Dragon Chinese · Admin</h1>
        <button onClick={logout} className="text-sm font-semibold text-paper/70 underline">Log out</button>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {tabBtn('orders', `Orders${newCount ? ` (${newCount} new)` : ''}`)}
        {tabBtn('shop', 'Shop')}
        <button onClick={enableSound} className={`ml-auto rounded-full px-4 py-2 text-sm font-bold ${sound ? 'bg-emerald-600 text-white' : 'border border-gold/40 text-paper/80'}`}>{sound ? 'Sound on' : 'Turn sound on'}</button>
      </div>
      {error && <p role="alert" className="mt-3 rounded-xl bg-red-950/50 p-3 text-sm text-red-200">{error}</p>}

      {tab === 'orders' && (
        <>
          <div className="mt-4 flex gap-2">
            {[['active', 'Active'], ['done', 'Finished']].map(([id, l]) => (
              <button key={id} onClick={() => setFilter(id)} className={`rounded-full border px-4 py-1.5 text-sm font-semibold ${filter === id ? 'border-gold bg-gold text-ink' : 'border-gold/40 text-paper/80'}`}>{l}</button>
            ))}
          </div>
          <p className="mt-2 text-xs text-paper/50">This page checks for new orders every 10 seconds. Keep it open.</p>
          <div className="mt-4 space-y-4">
            {shown.length === 0 ? <p className="text-paper/70">No orders here yet.</p> : shown.map((o) => <OrderCard key={o.id} o={o} onStatus={changeStatus} onPaid={markPaid} />)}
          </div>
        </>
      )}

      {tab === 'shop' && (
        <div className="mt-6">
          {!menu ? <p className="text-paper/70">Loading…</p> : (
            <>
              <div className="flex items-center justify-between rounded-2xl border border-gold/25 bg-[#1d1210] p-4">
                <div>
                  <div className="font-semibold">Taking orders</div>
                  <div className="text-sm text-paper/60">Turn off to stop all new orders.</div>
                </div>
                <Toggle on={menu.settings.accepting_orders !== false} onChange={setAccepting} label="Taking orders" />
              </div>
              <h2 className="mt-6 font-display text-xl text-gold">Dishes in stock</h2>
              <div className="mt-3 space-y-3">
                {menu.dishes.map((d) => (
                  <div key={d.id} className="flex items-center justify-between rounded-2xl border border-gold/25 bg-[#1d1210] p-4">
                    <div>
                      <div className="font-semibold">{d.name}</div>
                      <div className="text-sm text-paper/60">Full ₹{d.full} · Half ₹{d.half}</div>
                    </div>
                    <Toggle on={d.available} onChange={(v) => setAvailable(d, v)} label={`${d.name} available`} />
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}

export default function Root() {
  const [hash, setHash] = useState(window.location.hash)
  useEffect(() => {
    const f = () => setHash(window.location.hash)
    window.addEventListener('hashchange', f)
    return () => window.removeEventListener('hashchange', f)
  }, [])
  return hash === '#admin' ? <Admin /> : <Shop />
}
