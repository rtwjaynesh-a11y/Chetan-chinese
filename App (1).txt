import { useEffect, useMemo, useRef, useState } from 'react'
import { RESTAURANT } from './menu.js'

// ---------- DATABASE (Supabase) ----------
// These two values are PUBLIC and safe in the browser. The real protection
// is the security rules (RLS) inside the database.
const SB_URL = (import.meta.env.VITE_SUPABASE_URL || '').replace(/\/$/, '')
const SB_KEY = import.meta.env.VITE_SUPABASE_KEY || ''

// Used until the admin saves details in the database.
const FALLBACK = {
  phone: '+91 99256 70677',
  address: 'Zab, Jetpur Pavi, Chhota Udepur, Gujarat 391135',
  upiId: 'chetanrathava6@oksbi',
  upiName: 'Dragon Chinese',
}

// Current hour in India (the restaurant's time), whatever the phone's own clock says.
function istHour() {
  return Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', hour: 'numeric', hourCycle: 'h23' }).format(new Date()))
}

function haversineKm(lat1, lng1, lat2, lng2) {
  const rad = (x) => (x * Math.PI) / 180
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2
  return 6371 * 2 * Math.asin(Math.sqrt(a))
}

// ---------- QR CODE (small built-in generator, checked against a real QR reader) ----------
// Minimal QR code generator: byte mode, error correction level L, versions 1-6.
function qrMatrix(text) {
  const bytes = Array.from(new TextEncoder().encode(text))
  const VERS = [null,
    { ec: 7, blocks: [[1, 19]], align: [] },
    { ec: 10, blocks: [[1, 34]], align: [6, 18] },
    { ec: 15, blocks: [[1, 55]], align: [6, 22] },
    { ec: 20, blocks: [[1, 80]], align: [6, 26] },
    { ec: 26, blocks: [[1, 108]], align: [6, 30] },
    { ec: 18, blocks: [[2, 68]], align: [6, 34] },
  ]
  const dataCw = (v) => VERS[v].blocks.reduce((s, [n, d]) => s + n * d, 0)
  let ver = 1
  while (ver <= 6 && bytes.length > Math.floor((dataCw(ver) * 8 - 12) / 8)) ver++
  if (ver > 6) throw new Error('Text too long for QR')
  const size = 17 + 4 * ver

  const bits = []
  const put = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1) }
  put(4, 4); put(bytes.length, 8); bytes.forEach((b) => put(b, 8))
  const cap = dataCw(ver) * 8
  put(0, Math.min(4, cap - bits.length))
  while (bits.length % 8) bits.push(0)
  for (let pad = 0xec; bits.length < cap; pad = pad === 0xec ? 0x11 : 0xec) put(pad, 8)
  const data = []
  for (let i = 0; i < bits.length; i += 8) { let v = 0; for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j]; data.push(v) }

  const EXP = new Array(512), LOG = new Array(256)
  let x = 1
  for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]
  const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0)
  const rsGen = (n) => {
    let g = [1]
    for (let i = 0; i < n; i++) {
      const ng = new Array(g.length + 1).fill(0)
      for (let j = 0; j < g.length; j++) { ng[j] ^= g[j]; ng[j + 1] ^= mul(g[j], EXP[i]) }
      g = ng
    }
    return g
  }
  const rsEnc = (d, n) => {
    const g = rsGen(n), res = new Array(n).fill(0)
    for (const b of d) {
      const f = b ^ res[0]
      res.shift(); res.push(0)
      if (f) for (let i = 0; i < n; i++) res[i] ^= mul(g[i + 1], f)
    }
    return res
  }

  const blocks = []
  let pos = 0
  for (const [n, d] of VERS[ver].blocks) for (let i = 0; i < n; i++) { blocks.push(data.slice(pos, pos + d)); pos += d }
  const ecs = blocks.map((b) => rsEnc(b, VERS[ver].ec))
  const out = []
  const maxD = Math.max(...blocks.map((b) => b.length))
  for (let i = 0; i < maxD; i++) for (const b of blocks) if (i < b.length) out.push(b[i])
  for (let i = 0; i < VERS[ver].ec; i++) for (const e of ecs) out.push(e[i])
  const outBits = []
  for (const b of out) for (let i = 7; i >= 0; i--) outBits.push((b >>> i) & 1)

  const grid = () => Array.from({ length: size }, () => new Array(size).fill(false))
  const m = grid(), fn = grid()
  const setFn = (r, c, v) => { if (r < 0 || c < 0 || r >= size || c >= size) return; m[r][c] = v; fn[r][c] = true }
  const finder = (r0, c0) => {
    for (let dr = -1; dr <= 7; dr++) for (let dc = -1; dc <= 7; dc++) {
      const inb = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6
      setFn(r0 + dr, c0 + dc, inb && (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4)))
    }
  }
  finder(0, 0); finder(0, size - 7); finder(size - 7, 0)
  for (let i = 8; i < size - 8; i++) { setFn(6, i, i % 2 === 0); setFn(i, 6, i % 2 === 0) }
  if (ver >= 2) {
    const a = VERS[ver].align[1]
    for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) setFn(a + dr, a + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1)
  }
  for (let i = 0; i < 9; i++) { if (!fn[8][i]) setFn(8, i, false); if (!fn[i][8]) setFn(i, 8, false) }
  for (let i = 0; i < 8; i++) { setFn(8, size - 1 - i, false); setFn(size - 1 - i, 8, false) }
  setFn(size - 8, 8, true)

  let bi = 0
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5
    for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
      const c = right - j
      const up = ((right + 1) & 2) === 0
      const r = up ? size - 1 - vert : vert
      if (!fn[r][c]) { m[r][c] = bi < outBits.length ? outBits[bi] === 1 : false; bi++ }
    }
  }

  const MASKS = [
    (r, c) => (r + c) % 2 === 0, (r, c) => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
    (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
    (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => ((((r + c) % 2) + ((r * c) % 3)) % 2) === 0,
  ]
  const penalty = (g) => {
    let p = 0, dark = 0
    const line = (get) => {
      let run = 1, hist = ''
      for (let i = 0; i < size; i++) {
        const v = get(i)
        hist += v ? '1' : '0'
        if (i > 0 && v === get(i - 1)) run++
        else { if (run >= 5) p += run - 2; run = 1 }
      }
      if (run >= 5) p += run - 2
      const pats = ['10111010000', '00001011101']
      for (const pt of pats) { let k = hist.indexOf(pt); while (k !== -1) { p += 40; k = hist.indexOf(pt, k + 1) } }
    }
    for (let r = 0; r < size; r++) line((i) => g[r][i])
    for (let c = 0; c < size; c++) line((i) => g[i][c])
    for (let r = 0; r < size - 1; r++) for (let c = 0; c < size - 1; c++) if (g[r][c] === g[r][c + 1] && g[r][c] === g[r + 1][c] && g[r][c] === g[r + 1][c + 1]) p += 3
    for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (g[r][c]) dark++
    const total = size * size
    p += (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10
    return p
  }
  const bit = (v, i) => ((v >>> i) & 1) === 1
  const build = (mask) => {
    const g = m.map((row) => row.slice())
    for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (!fn[r][c] && MASKS[mask](r, c)) g[r][c] = !g[r][c]
    const d = (1 << 3) | mask
    let rem = d
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537)
    const f = ((d << 10) | rem) ^ 0x5412
    const set = (r, c, v) => { g[r][c] = v }
    for (let i = 0; i <= 5; i++) set(i, 8, bit(f, i))
    set(7, 8, bit(f, 6)); set(8, 8, bit(f, 7)); set(8, 7, bit(f, 8))
    for (let i = 9; i < 15; i++) set(8, 14 - i, bit(f, i))
    for (let i = 0; i < 8; i++) set(8, size - 1 - i, bit(f, i))
    for (let i = 8; i < 15; i++) set(size - 15 + i, 8, bit(f, i))
    set(size - 8, 8, true)
    return g
  }
  let best = null, bestP = Infinity
  for (let k = 0; k < 8; k++) { const g = build(k); const p = penalty(g); if (p < bestP) { bestP = p; best = g } }
  return best
}

function QrCode({ text, size = 200 }) {
  const m = useMemo(() => qrMatrix(text), [text])
  const n = m.length, q = 4
  let d = ''
  m.forEach((row, r) => row.forEach((v, c) => { if (v) d += `M${c + q} ${r + q}h1v1h-1z` }))
  return (
    <svg viewBox={`0 0 ${n + q * 2} ${n + q * 2}`} width={size} height={size} role="img" aria-label="UPI payment QR code" shapeRendering="crispEdges">
      <rect width="100%" height="100%" fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  )
}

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
      full: p.price_full, half: p.price_half, available: p.available, image: p.image_url,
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
function LogoMark({ url, className, textClass }) {
  return url ? (
    <img src={url} alt="Dragon Chinese logo" className={`${className} rounded-full border border-gold bg-lacquer object-cover`} />
  ) : (
    <div className={`${className} flex items-center justify-center rounded-full border border-gold bg-lacquer font-display text-gold ${textClass}`} aria-hidden="true">龍</div>
  )
}

function Header({ open, logo }) {
  return (
    <header className="sticky top-0 z-20 border-b border-gold/20 bg-ink/95 backdrop-blur">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
        <div className="flex items-center gap-3">
          <LogoMark url={logo} className="h-10 w-10" textClass="text-xl" />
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

function Hero({ open, opens, closes, logo, onTrack }) {
  return (
    <section className="relative overflow-hidden bg-gradient-to-b from-lacquer via-[#4a0a0e] to-ink">
      <div className="mx-auto grid max-w-5xl items-center gap-6 px-4 py-12 md:grid-cols-[1.2fr_1fr] md:py-20">
        <div>
          <h1 className="font-display text-4xl leading-tight text-paper md:text-6xl">Hot from the wok, straight to your table</h1>
          <p className="mt-4 max-w-md text-lg text-paper/80">Noodles, Manchurian and soup, cooked fresh. Choose Full or Half and pay only for what you eat.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <a href="#menu" className="inline-block rounded-full bg-gold px-7 py-3 font-bold text-ink transition hover:bg-[#e8bf68] focus:outline-none focus-visible:ring-4 focus-visible:ring-gold/50">See the menu</a>
            <button onClick={onTrack} className="rounded-full border border-gold/60 px-6 py-3 font-bold text-paper focus:outline-none focus-visible:ring-4 focus-visible:ring-gold/50">Track my order</button>
          </div>
          <p className="mt-4 text-sm text-paper/60">{open ? 'We are cooking' : 'We are closed right now'} · {formatHour(opens)} to {formatHour(closes)}</p>
        </div>
        {logo ? (
          <img src={logo} alt="Dragon Chinese logo" className="seal-in mx-auto h-48 w-48 rounded-full border-4 border-gold bg-crimson object-cover shadow-[0_0_60px_rgba(212,166,74,0.25)] md:h-64 md:w-64" />
        ) : (
          <div className="seal-in mx-auto flex h-48 w-48 items-center justify-center rounded-full border-4 border-gold bg-crimson shadow-[0_0_60px_rgba(212,166,74,0.25)] md:h-64 md:w-64" aria-hidden="true">
            <span className="font-display text-8xl text-gold md:text-9xl">龍</span>
          </div>
        )}
      </div>
    </section>
  )
}

function DishCard({ dish, symbol, onAdd }) {
  const [size, setSize] = useState('full')
  const price = size === 'full' ? dish.full : dish.half
  return (
    <article className={`rounded-2xl border border-gold/25 bg-[#1d1210] p-5 ${dish.available ? '' : 'opacity-60'}`}>
      {dish.image && <img src={dish.image} alt={dish.name} loading="lazy" className="mb-4 aspect-[4/3] w-full rounded-xl object-cover" />}
      <div className="flex items-start gap-4">
        {!dish.image && <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-lacquer font-display text-3xl text-gold" aria-hidden="true">{symbol}</div>}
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
  const phone = settings.phone || FALLBACK.phone
  const address = settings.address || FALLBACK.address
  const digits = phone.replace(/\D/g, '')
  const intl = digits.length === 10 ? '91' + digits : digits
  const btn = 'rounded-full px-6 py-3 font-bold focus:outline-none focus-visible:ring-4 focus-visible:ring-gold/50'
  return (
    <footer className="border-t border-gold/20 bg-[#0c0605]">
      <div className="mx-auto max-w-5xl px-4 py-10">
        <h2 className="font-display text-2xl text-gold">Find us</h2>
        <p className="mt-3 text-paper/80">{address}</p>
        <a href={`tel:+${intl}`} className="mt-4 block font-display text-3xl text-gold">{phone}</a>
        <div className="mt-4 flex flex-wrap gap-3">
          <a href={`tel:+${intl}`} className={`${btn} bg-gold text-ink`}>Call now</a>
          <a href={`https://wa.me/${intl}`} target="_blank" rel="noreferrer" className={`${btn} bg-emerald-600 text-white`}>WhatsApp</a>
          <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`} target="_blank" rel="noreferrer" className={`${btn} border border-gold/50 text-paper`}>Open in Maps</a>
        </div>
        <p className="mt-8 text-sm text-paper/40">© {new Date().getFullYear()} {RESTAURANT.name}</p>
      </div>
    </footer>
  )
}


const inputCls = 'w-full rounded-xl border border-gold/30 bg-ink px-4 py-3 text-paper placeholder:text-paper/40 focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/40'

// ---------- CUSTOMER LOGIN (mobile OTP). Used only when the admin turns "Require login" ON ----------
const CUST_KEY = 'dragon-customer-session-v1'
const last10 = (p) => String(p || '').replace(/\D/g, '').slice(-10)
const getCust = () => { try { return JSON.parse(localStorage.getItem(CUST_KEY) || 'null') } catch { return null } }
function saveCust(d, prev) {
  const s = { access: d.access_token, refresh: d.refresh_token, exp: Date.now() + (d.expires_in - 60) * 1000, phone: (d.user && d.user.phone) || (prev && prev.phone) || '' }
  localStorage.setItem(CUST_KEY, JSON.stringify(s))
  return s
}
async function custToken() {
  const s = getCust()
  if (!s) return null
  if (Date.now() < s.exp) return s.access
  try { return saveCust(await authCall('token?grant_type=refresh_token', { refresh_token: s.refresh }), s).access } catch { localStorage.removeItem(CUST_KEY); return null }
}

function PhoneLogin({ onLoggedIn }) {
  const [phone, setPhone] = useState(() => (needLogin && getCust() ? last10(getCust().phone) : ''))
  const [code, setCode] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  async function send() {
    if (!/^[6-9][0-9]{9}$/.test(phone)) return setErr('Enter a valid 10-digit mobile number.')
    setBusy(true); setErr('')
    try { await authCall('otp', { phone: '+91' + phone, channel: 'sms' }); setSent(true) } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  async function verify() {
    if (!/^[0-9]{4,8}$/.test(code)) return setErr('Enter the code from the SMS.')
    setBusy(true); setErr('')
    try { saveCust(await authCall('verify', { type: 'sms', phone: '+91' + phone, token: code })); onLoggedIn() } catch (e) { setErr(e.message); setBusy(false) }
  }
  return (
    <div className="mt-4 space-y-3 text-left">
      <p className="text-paper/80">Log in with your mobile number to place your order.</p>
      <input className={inputCls} inputMode="numeric" placeholder="Mobile number (10 digits)" maxLength={10} value={phone} disabled={sent} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))} />
      {sent && <input className={inputCls} inputMode="numeric" placeholder="Code from SMS" maxLength={8} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />}
      {err && <p role="alert" className="rounded-xl bg-red-950/50 p-3 text-sm text-red-200">{err}</p>}
      <button onClick={sent ? verify : send} disabled={busy} className="w-full rounded-full bg-gold py-3 font-bold text-ink disabled:opacity-60">{busy ? 'Please wait…' : sent ? 'Verify and continue' : 'Send code'}</button>
      {sent && <button onClick={() => { setSent(false); setCode('') }} className="text-sm text-paper/70 underline">Use a different number</button>}
    </div>
  )
}

// ---------- ORDER TRACKING + UPI PAYMENT (customer side) ----------
const LAST_KEY = 'dragon-last-order'
const STEPS = ['placed', 'accepted', 'preparing', 'ready', 'completed']
const STEP_LABEL = { placed: 'Order placed', accepted: 'Accepted', preparing: 'Being prepared', ready: 'Ready', completed: 'Completed' }

function Tracker({ orderNo, phone, onData }) {
  const [t, setT] = useState(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    let stop = false, timer
    async function tick() {
      try {
        const r = await sb('rpc/track_order', { method: 'POST', body: JSON.stringify({ p_order_no: Number(orderNo), p_phone: phone }) })
        if (stop) return
        if (!r) { setErr('Order not found. Please check the order number and mobile number.'); return }
        setT(r); setErr(''); if (onData) onData(r)
        if (['completed', 'rejected', 'cancelled'].includes(r.status)) return
      } catch (e) { if (!stop) setErr(e.message) }
      timer = setTimeout(tick, 8000)
    }
    tick()
    return () => { stop = true; clearTimeout(timer) }
  }, [orderNo, phone])

  if (err && !t) return <p className="mt-4 rounded-xl bg-red-950/50 p-3 text-sm text-red-200">{err}</p>
  if (!t) return <p className="mt-4 text-paper/60">Checking your order…</p>
  if (t.status === 'rejected' || t.status === 'cancelled') {
    return <p className="mt-4 rounded-xl bg-red-950/50 p-3 text-red-200">Sorry, this order was {t.status}. Please call the restaurant.</p>
  }
  const at = STEPS.indexOf(t.status)
  const readyLabel = t.order_type === 'delivery' ? 'Out for delivery' : t.order_type === 'takeaway' ? 'Ready for pickup' : 'Ready'
  return (
    <>
    {t.rider_name && t.status === 'ready' && t.order_type === 'delivery' && (
      <div className="mt-4 text-center">
        <p className="rounded-xl bg-emerald-950/40 p-3 text-emerald-200">Your rider: <span className="font-bold">{t.rider_name}</span>{t.rider_phone && <> · <a className="underline" href={`tel:${t.rider_phone}`}>Call</a></>}</p>
        {t.rider_lat != null && <RiderLive t={t} />}
      </div>
    )}
    <ol className="mx-auto mt-4 max-w-xs space-y-2 text-left">
      {STEPS.map((st, i) => (
        <li key={st} className={`flex items-center gap-3 ${i <= at ? 'text-paper' : 'text-paper/40'}`}>
          <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${i < at ? 'bg-emerald-500 text-white' : i === at ? 'bg-gold text-ink' : 'border border-paper/30'}`}>{i < at ? '✓' : i + 1}</span>
          <span className={i === at ? 'font-semibold' : ''}>{st === 'ready' ? readyLabel : STEP_LABEL[st]}</span>
        </li>
      ))}
    </ol>
    </>
  )
}

function PayBox({ amount, orderNo, settings }) {
  const upiId = settings.upi_id || FALLBACK.upiId
  const name = settings.upi_name || FALLBACK.upiName
  const link = `upi://pay?pa=${upiId}&pn=${encodeURIComponent(name)}&am=${Number(amount).toFixed(2)}&cu=INR&tn=${encodeURIComponent('Order ' + orderNo)}`
  return (
    <div className="mt-5 rounded-2xl border border-gold/30 bg-ink p-4 text-center">
      <div className="font-semibold text-paper">Pay ₹{amount} by UPI</div>
      <div className="mx-auto mt-3 w-fit rounded-xl bg-white p-2"><QrCode text={link} size={190} /></div>
      <a href={link} className="mt-3 inline-block rounded-full bg-gold px-6 py-3 font-bold text-ink">Open UPI app</a>
      <p className="mt-3 text-sm text-paper/70">UPI ID: <span className="font-semibold text-paper">{upiId}</span></p>
      <p className="mt-1 text-xs text-paper/50">Your payment is confirmed by the restaurant. Please show this order number at the counter.</p>
    </div>
  )
}

async function loadRazorpay() {
  if (window.Razorpay) return
  await new Promise((res, rej) => {
    const sc = document.createElement('script')
    sc.src = 'https://checkout.razorpay.com/v1/checkout.js'
    sc.onload = res
    sc.onerror = () => rej(new Error('Could not open the payment window. Check your internet.'))
    document.body.appendChild(sc)
  })
}

// Opens the online payment window. The order is marked Paid only by the server after the bank confirms.
async function payOnline(orderNo, phone) {
  const r = await fetch(`${SB_URL}/functions/v1/create-payment`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` },
    body: JSON.stringify({ order_no: orderNo, phone }),
  })
  const d = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(d.error || 'Could not start the payment.')
  await loadRazorpay()
  return new Promise((resolve) => {
    const rz = new window.Razorpay({
      key: d.key_id, amount: d.amount, currency: 'INR', name: 'Dragon Chinese', description: `Order #${orderNo}`,
      order_id: d.razorpay_order_id, prefill: { contact: phone }, theme: { color: '#B3141C' },
      handler: () => resolve(true), modal: { ondismiss: () => resolve(false) },
    })
    rz.on('payment.failed', () => resolve(false))
    rz.open()
  })
}

// Small map built from OpenStreetMap tiles (no key needed).
function LiveMap({ rider, dest, shop }) {
  const V = 300
  const pts = [rider, dest, shop].filter(Boolean)
  const proj = (lat, lng, z) => {
    const n = 256 * 2 ** z
    const sn = Math.sin((lat * Math.PI) / 180)
    return [((lng + 180) / 360) * n, (0.5 - Math.log((1 + sn) / (1 - sn)) / (4 * Math.PI)) * n]
  }
  let z = 17
  for (; z > 3; z--) {
    const ps = pts.map((p) => proj(p.lat, p.lng, z))
    const xs = ps.map((p) => p[0]), ys = ps.map((p) => p[1])
    if (Math.max(...xs) - Math.min(...xs) < V * 0.7 && Math.max(...ys) - Math.min(...ys) < V * 0.7) break
  }
  const ps = pts.map((p) => proj(p.lat, p.lng, z))
  const xs = ps.map((p) => p[0]), ys = ps.map((p) => p[1])
  const ox = (Math.min(...xs) + Math.max(...xs)) / 2 - V / 2
  const oy = (Math.min(...ys) + Math.max(...ys)) / 2 - V / 2
  const max = 2 ** z
  const tiles = []
  for (let tx = Math.floor(ox / 256); tx <= Math.floor((ox + V) / 256); tx++) {
    for (let ty = Math.floor(oy / 256); ty <= Math.floor((oy + V) / 256); ty++) {
      if (ty < 0 || ty >= max) continue
      tiles.push(<img key={`${tx}-${ty}`} alt="" src={`https://tile.openstreetmap.org/${z}/${((tx % max) + max) % max}/${ty}.png`} style={{ position: 'absolute', left: tx * 256 - ox, top: ty * 256 - oy, width: 256, height: 256 }} />)
    }
  }
  const mark = (p, color, label) => {
    if (!p) return null
    const [x, y] = proj(p.lat, p.lng, z)
    return (
      <div key={label} style={{ position: 'absolute', left: x - ox - 8, top: y - oy - 8 }}>
        <div style={{ width: 16, height: 16, borderRadius: 9999, background: color, border: '3px solid #fff', boxShadow: '0 0 4px #000' }} />
        <div style={{ position: 'absolute', left: 18, top: -2, fontSize: 11, fontWeight: 700, color: '#000', background: '#fff', padding: '0 4px', borderRadius: 4, whiteSpace: 'nowrap' }}>{label}</div>
      </div>
    )
  }
  return (
    <div className="mx-auto mt-3 overflow-hidden rounded-xl border border-gold/30" style={{ position: 'relative', width: V, height: V }}>
      {tiles}
      {mark(shop, '#7A0F14', 'Shop')}{mark(dest, '#2563eb', 'You')}{mark(rider, '#16a34a', 'Rider')}
      <div style={{ position: 'absolute', right: 2, bottom: 2, fontSize: 9, background: 'rgba(255,255,255,.8)', padding: '0 3px' }}>© OpenStreetMap</div>
    </div>
  )
}

function RiderLive({ t }) {
  const rider = { lat: t.rider_lat, lng: t.rider_lng }
  const dest = t.dest_lat != null ? { lat: t.dest_lat, lng: t.dest_lng } : null
  const shop = t.shop_lat != null ? { lat: t.shop_lat, lng: t.shop_lng } : null
  const km = dest ? haversineKm(rider.lat, rider.lng, dest.lat, dest.lng) : null
  const mins = km != null ? Math.max(2, Math.round((km / 25) * 60)) : null
  const age = t.rider_seen ? Math.round((Date.now() - new Date(t.rider_seen).getTime()) / 60000) : 0
  return (
    <div className="mt-3">
      {km != null && <p className="font-semibold text-paper">Rider is about {km.toFixed(1)} km away · around {mins} min</p>}
      {age >= 2 && <p className="text-xs text-paper/50">Rider location updated {age} min ago</p>}
      <LiveMap rider={rider} dest={dest} shop={shop} />
      <a href={`https://www.google.com/maps/search/?api=1&query=${rider.lat},${rider.lng}`} target="_blank" rel="noreferrer" className="mt-2 inline-block text-sm text-gold underline">Open rider location in Google Maps</a>
    </div>
  )
}

function Placed({ info, settings, onClose }) {
  const [t, setT] = useState(null)
  const [msg, setMsg] = useState('')
  const [paying, setPaying] = useState(false)
  const paid = t && t.payment_status === 'paid'
  async function startPay() {
    setPaying(true); setMsg('')
    try {
      const ok = await payOnline(info.order_no, info.phone)
      setMsg(ok ? 'Payment done. Confirming with the bank…' : 'Payment was not completed. Tap "Pay now" to try again.')
    } catch (e) { setMsg(e.message) } finally { setPaying(false) }
  }
  useEffect(() => { if (info.pay === 'online') startPay() }, [])
  const unpaid = !paid && (info.pay === 'upi' || info.pay === 'online')
  return (
    <div className="py-4 text-center">
      <div className="font-display text-3xl text-gold">Order placed!</div>
      <div className="mt-2 text-paper/80">Your order number</div>
      <div className="font-display text-5xl text-paper">#{info.order_no}</div>
      <p className="mt-2 text-paper/80">Total: <span className="font-bold text-gold">₹{info.total}</span></p>
      {unpaid && <p className="mt-3 rounded-xl bg-amber-950/40 p-3 text-sm text-amber-200">Your order starts cooking after the payment is confirmed.</p>}
      <Tracker orderNo={info.order_no} phone={info.phone} onData={setT} />
      {paid && <p className="mt-4 rounded-xl bg-emerald-950/50 p-3 text-emerald-200">Payment received. Thank you!</p>}
      {!paid && info.pay === 'online' && (
        <div className="mt-4">
          {msg && <p className="mb-2 text-sm text-paper/80">{msg}</p>}
          <button onClick={startPay} disabled={paying} className="rounded-full bg-gold px-8 py-3 font-bold text-ink disabled:opacity-60">{paying ? 'Opening…' : `Pay now ₹${info.total}`}</button>
        </div>
      )}
      {!paid && info.pay === 'upi' && <PayBox amount={info.total} orderNo={info.order_no} settings={settings} />}
      {!paid && info.pay === 'cash' && <p className="mt-4 text-paper/80">Please pay <span className="font-bold text-gold">₹{info.total}</span> in cash.</p>}
      <button onClick={onClose} className={`mt-6 rounded-full px-8 py-3 font-bold ${unpaid ? 'border border-gold/50 text-paper' : 'bg-gold text-ink'}`}>{unpaid ? 'Close (payment pending)' : 'Done'}</button>
    </div>
  )
}

function TrackDrawer({ onClose }) {
  let saved = null
  try { saved = JSON.parse(localStorage.getItem(LAST_KEY) || 'null') } catch { /* ignore */ }
  const [q, setQ] = useState(saved)
  const [no, setNo] = useState('')
  const [ph, setPh] = useState('')
  const [err, setErr] = useState('')
  const cust = getCust()
  const [hist, setHist] = useState(null)
  useEffect(() => {
    if (!cust) return
    custToken().then((tk) => (tk ? sb('orders?select=order_no,status,total,created_at&order=created_at.desc&limit=15', {}, tk) : []))
      .then(setHist).catch(() => setHist([]))
  }, [])
  function go() {
    if (!/^[0-9]{1,9}$/.test(no)) return setErr('Enter your order number, like 8.')
    if (!/^[6-9][0-9]{9}$/.test(ph)) return setErr('Enter the 10-digit mobile number used for the order.')
    const v = { no: Number(no), phone: ph }
    try { localStorage.setItem(LAST_KEY, JSON.stringify(v)) } catch { /* ignore */ }
    setErr(''); setQ(v)
  }
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/70" onClick={onClose}>
      <div role="dialog" aria-label="Track your order" className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border-t border-gold/40 bg-[#1d1210] p-5 text-center" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl text-gold">Track your order</h2>
          <button onClick={onClose} className="rounded-full border border-gold/40 px-4 py-1.5 text-sm font-semibold">Close</button>
        </div>
        {q ? (
          <>
            <div className="mt-4 font-display text-4xl text-paper">#{q.no}</div>
            <Tracker orderNo={q.no} phone={q.phone} />
            <button onClick={() => setQ(null)} className="mt-5 text-sm font-semibold text-paper/70 underline">Track a different order</button>
          </>
        ) : (
          <div className="mt-4 space-y-3 text-left">
            {cust && hist && hist.length > 0 && (
              <div>
                <div className="font-semibold text-paper">My orders</div>
                <ul className="mt-2 space-y-2">
                  {hist.map((h) => (
                    <li key={h.order_no}>
                      <button onClick={() => setQ({ no: h.order_no, phone: last10(cust.phone) })} className="flex w-full items-center justify-between rounded-xl border border-gold/25 px-4 py-3 text-left">
                        <span>#{h.order_no} · ₹{h.total}</span><span className="text-sm capitalize text-paper/60">{h.status}</span>
                      </button>
                    </li>
                  ))}
                </ul>
                <button onClick={() => { localStorage.removeItem(CUST_KEY); setHist(null); setQ(null) }} className="mt-2 text-sm text-paper/60 underline">Log out</button>
              </div>
            )}
            <input className={inputCls} inputMode="numeric" placeholder="Order number" value={no} onChange={(e) => setNo(e.target.value.replace(/\D/g, ''))} />
            <input className={inputCls} inputMode="numeric" placeholder="Mobile number used for the order" maxLength={10} value={ph} onChange={(e) => setPh(e.target.value.replace(/\D/g, ''))} />
            {err && <p role="alert" className="rounded-xl bg-red-950/50 p-3 text-sm text-red-200">{err}</p>}
            <button onClick={go} className="w-full rounded-full bg-gold py-3 font-bold text-ink">Track</button>
          </div>
        )}
      </div>
    </div>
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


function Checkout({ dishes, cart, settings, onBack, onDone }) {
  const needLogin = settings.require_login === true
  const [cust, setCust] = useState(getCust)
  const [type, setType] = useState('dine_in')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [table, setTable] = useState('')
  const [address, setAddress] = useState('')
  const [landmark, setLandmark] = useState('')
  const [pay, setPay] = useState('cash')
  const [loc, setLoc] = useState(null)
  const [locErr, setLocErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const subtotal = subtotalOf(dishes, cart)
  const delivery = type === 'delivery' ? settings.delivery_charge || 0 : 0

  const areaOn = settings.shop_lat != null && settings.shop_lng != null
  const radius = Number(settings.delivery_radius_km || 5)
  const dist = loc && areaOn ? haversineKm(settings.shop_lat, settings.shop_lng, loc.lat, loc.lng) : null
  const outside = dist != null && dist > radius

  function getLocation() {
    setLocErr('')
    if (!navigator.geolocation) return setLocErr('Location is not available on this phone.')
    navigator.geolocation.getCurrentPosition(
      (p) => setLoc({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }),
      () => setLocErr('Could not get your location. Please allow location access, or just write your address.'),
      { enableHighAccuracy: true, timeout: 15000 }
    )
  }

  async function submit() {
    setError('')
    if (name.trim().length < 2) return setError('Please enter your name.')
    if (!/^[6-9][0-9]{9}$/.test(phone)) return setError('Please enter a valid 10-digit mobile number.')
    if (type === 'dine_in' && !table.trim()) return setError('Please enter your table number.')
    if (type === 'delivery' && address.trim().length < 10) return setError('Please enter your full delivery address.')
    if (type === 'delivery' && areaOn && !loc) return setError('Please tap "Share my location" so we can check our delivery area.')
    if (type === 'delivery' && outside) return setError(`Sorry, we deliver only within ${radius} km. You are about ${dist.toFixed(1)} km away. Please choose takeaway or dine-in.`)
    setBusy(true)
    try {
      const result = await sb('rpc/place_order', {
        method: 'POST',
        body: JSON.stringify({
          p_order_type: type, p_name: name, p_phone: phone,
          p_table_no: table, p_address: address, p_landmark: landmark,
          p_payment_method: pay === 'online' ? 'upi' : pay,
          p_items: cart.map((l) => ({ id: l.id, size: l.size, qty: l.qty })),
        }),
      }, await custToken())
      if (type === 'delivery' && loc) {
        try {
          await sb('rpc/set_order_location', { method: 'POST', body: JSON.stringify({ p_order_no: result.order_no, p_phone: phone, p_lat: loc.lat, p_lng: loc.lng }) })
        } catch { /* location is optional */ }
      }
      onDone(result, phone, pay)
    } catch (e) {
      setError(e.message)
      setBusy(false)
    }
  }

  const typeBtn = (id, label) => (
    <button key={id} onClick={() => setType(id)} aria-pressed={type === id}
      className={`rounded-full border px-3 py-2 text-sm font-semibold ${type === id ? 'border-gold bg-gold text-ink' : 'border-gold/40 text-paper/80'}`}>{label}</button>
  )

  if (needLogin && !cust) {
    return (
      <div>
        <button onClick={onBack} className="text-sm font-semibold text-gold">← Back to cart</button>
        <h2 className="mt-3 font-display text-2xl text-gold">Login</h2>
        <PhoneLogin onLoggedIn={() => { const c = getCust(); setCust(c); setPhone(last10(c && c.phone)) }} />
      </div>
    )
  }

  return (
    <div>
      <button onClick={onBack} className="text-sm font-semibold text-gold">← Back to cart</button>
      <h2 className="mt-3 font-display text-2xl text-gold">Your details</h2>

      <div className="mt-4 grid grid-cols-3 gap-2">
        {typeBtn('dine_in', 'Dine-in')}{typeBtn('takeaway', 'Takeaway')}{typeBtn('delivery', 'Delivery')}
      </div>

      <div className="mt-4 space-y-3">
        <input className={inputCls} placeholder="Your name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
        <input className={inputCls} placeholder="Mobile number (10 digits)" inputMode="numeric" value={phone} maxLength={10} readOnly={needLogin} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))} />
        {needLogin && <button onClick={() => { localStorage.removeItem(CUST_KEY); setCust(null) }} className="text-xs text-paper/60 underline">Not you? Log out</button>}
        {type === 'dine_in' && <input className={inputCls} placeholder="Table number" value={table} maxLength={10} onChange={(e) => setTable(e.target.value)} />}
        {type === 'delivery' && (
          <>
            <textarea className={inputCls} rows={3} placeholder="Full delivery address" value={address} maxLength={300} onChange={(e) => setAddress(e.target.value)} />
            <input className={inputCls} placeholder="Landmark (optional)" value={landmark} maxLength={120} onChange={(e) => setLandmark(e.target.value)} />
            <button type="button" onClick={getLocation} className={`w-full rounded-xl border px-4 py-3 text-left font-semibold ${loc ? 'border-emerald-400/60 text-emerald-300' : 'border-gold/40 text-paper'}`}>
              {loc ? `Location saved ✓ (about ${Math.round(loc.acc)} m accurate)` : 'Share my location (helps the rider find you)'}
            </button>
            {locErr && <p className="text-sm text-red-200">{locErr}</p>}
            {areaOn && <p className={`text-sm ${outside ? 'text-red-200' : 'text-paper/60'}`}>{dist != null ? `You are about ${dist.toFixed(1)} km from us. ` : ''}We deliver within {radius} km.</p>}
          </>
        )}
      </div>

      <h3 className="mt-5 font-semibold text-paper">Payment</h3>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {[['cash', 'Cash'], settings.online_payments ? ['online', 'Pay online (UPI / card)'] : ['upi', 'UPI']].map(([id, label]) => (
          <button key={id} onClick={() => setPay(id)} aria-pressed={pay === id}
            className={`rounded-full border px-3 py-2 text-sm font-semibold ${pay === id ? 'border-gold bg-gold text-ink' : 'border-gold/40 text-paper/80'}`}>{label}</button>
        ))}
      </div>
      <p className="mt-2 text-sm text-paper/60">
        {pay === 'cash' ? 'Pay in cash at the counter or on delivery.' : pay === 'online' ? 'You will pay in the next step. Your order is confirmed automatically after payment.' : 'You will get a UPI QR in the next step. The restaurant confirms your payment.'}
      </p>

      <div className="mt-5 space-y-1 border-t border-gold/30 pt-4">
        <div className="flex justify-between text-paper/80"><span>Subtotal</span><span>₹{subtotal}</span></div>
        {type === 'delivery' && <div className="flex justify-between text-paper/80"><span>Delivery charge</span><span>₹{delivery}</span></div>}
        <div className="flex justify-between text-lg font-semibold"><span>Total</span><span className="font-display text-2xl text-gold">₹{subtotal + delivery}</span></div>
      </div>
      <p className="mt-1 text-xs text-paper/50">The final total is confirmed by our system when you place the order.</p>

      {error && <p role="alert" className="mt-3 rounded-xl bg-red-950/50 p-3 text-sm text-red-200">{error}</p>}
      <button onClick={submit} disabled={busy || outside}
        className="mt-4 w-full rounded-full bg-gold py-4 font-bold text-ink disabled:opacity-60">{busy ? 'Placing order…' : 'Place order'}</button>
    </div>
  )
}

function CartDrawer({ dishes, cart, settings, closedMsg, onChangeQty, onRemove, onClear, onOrdered, onClose }) {
  const [step, setStep] = useState('cart')
  const [placed, setPlaced] = useState(null)
  const accepting = settings.accepting_orders !== false
  const subtotal = subtotalOf(dishes, cart)
  const minOrder = settings.min_order || 0

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/70" onClick={onClose}>
      <div role="dialog" aria-label="Your cart" className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border-t border-gold/40 bg-[#1d1210] p-5" onClick={(e) => e.stopPropagation()}>
        {placed ? (
          <Placed info={placed} settings={settings} onClose={onClose} />
        ) : step === 'checkout' ? (
          <Checkout dishes={dishes} cart={cart} settings={settings} onBack={() => setStep('cart')}
            onDone={(r, ph, pm) => {
              setPlaced({ ...r, phone: ph, pay: pm })
              try { localStorage.setItem(LAST_KEY, JSON.stringify({ no: r.order_no, phone: ph })) } catch { /* ignore */ }
              onOrdered()
            }} />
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
                {accepting && closedMsg && <p className="mt-3 rounded-xl bg-red-950/50 p-3 text-sm text-red-200">{closedMsg}</p>}
                {accepting && subtotal < minOrder && <p className="mt-3 text-sm text-paper/70">Minimum order is ₹{minOrder}.</p>}
                <button onClick={() => setStep('checkout')} disabled={!accepting || !!closedMsg || subtotal < minOrder}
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
  const [trackOpen, setTrackOpen] = useState(false)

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
  const hour = istHour()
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
      <Header open={open} logo={s.logo_url} />
      <main>
        <Hero open={open} opens={opens} closes={closes} logo={s.logo_url} onTrack={() => setTrackOpen(true)} />
        <Menu menu={menu} status={status} error={error} onRetry={fetchMenu} onAdd={addToCart} />
      </main>
      <div className={validCart.length ? 'pb-24' : ''}><Footer settings={s} /></div>
      <CartBar dishes={menu.dishes} cart={validCart} onOpen={() => setCartOpen(true)} />
      {trackOpen && <TrackDrawer onClose={() => setTrackOpen(false)} />}
      {cartOpen && (
        <CartDrawer dishes={menu.dishes} cart={validCart} settings={s}
          closedMsg={hour >= opens && hour < closes ? '' : `We are closed right now. Orders open at ${formatHour(opens)}.`}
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
const ROLE_KEY = 'dragon-after-login'

function googleLogin(role) {
  localStorage.setItem(ROLE_KEY, role)
  window.location.href = `${SB_URL}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(window.location.origin + '/' + role + '.html')}`
}

// When Google sends the person back, the login tokens are in the address. Save them and tidy the address.
function consumeOAuthHash() {
  const h = window.location.hash
  if (!h.includes('access_token=')) return
  const p = new URLSearchParams(h.slice(1))
  const access = p.get('access_token')
  if (!access) return
  localStorage.setItem(ADMIN_KEY, JSON.stringify({ access, refresh: p.get('refresh_token'), exp: Date.now() + (Number(p.get('expires_in') || 3600) - 60) * 1000 }))
  const role = localStorage.getItem(ROLE_KEY)
  window.history.replaceState(null, '', window.location.pathname)
  if (role && !window.location.pathname.endsWith('/' + role + '.html')) window.location.replace('/' + role + '.html')
}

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

function AdminLogin({ onLoggedIn, role = 'admin' }) {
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
      <h1 className="font-display text-3xl text-gold">{role === 'rider' ? 'Rider login' : 'Admin login'}</h1>
      <div className="mt-6 space-y-3">
        <input className={inputCls} type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input className={inputCls} type="password" placeholder="Password" value={pw} onChange={(e) => setPw(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go()} />
      </div>
      {err && <p role="alert" className="mt-3 rounded-xl bg-red-950/50 p-3 text-sm text-red-200">{err}</p>}
      <button onClick={go} disabled={busy} className="mt-4 w-full rounded-full bg-gold py-3 font-bold text-ink disabled:opacity-60">{busy ? 'Logging in…' : 'Log in'}</button>
      <button onClick={() => googleLogin(role)} className="mt-3 w-full rounded-full border border-gold/50 py-3 font-bold text-paper">Continue with Google</button>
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
      {o.lat != null && (
        <div className="mt-2 flex gap-2">
          <a href={`https://www.google.com/maps/search/?api=1&query=${o.lat},${o.lng}`} target="_blank" rel="noreferrer" className="rounded-full border border-gold/50 px-4 py-2 text-sm font-bold text-gold">View on map</a>
          <a href={`https://www.google.com/maps/dir/?api=1&destination=${o.lat},${o.lng}`} target="_blank" rel="noreferrer" className="rounded-full bg-gold px-4 py-2 text-sm font-bold text-ink">Directions</a>
        </div>
      )}
      {o.riders && <div className="mt-2 text-sm text-paper/70">Rider: <span className="font-semibold text-paper">{o.riders.name}</span></div>}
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


// ---------- Admin: shop details, logo, dishes ----------
const slug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item'
const wholeNumber = (v, max) => { const n = Number(v); return v !== '' && Number.isInteger(n) && n >= 0 && n <= max ? n : null }

async function uploadImage(file, prefix, maxSize, type) {
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, maxSize / Math.max(bmp.width, bmp.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bmp.width * scale)
  canvas.height = Math.round(bmp.height * scale)
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise((res) => canvas.toBlob(res, type, 0.82))
  const ext = type === 'image/png' ? 'png' : 'jpg'
  const path = `${prefix}-${Date.now()}.${ext}`
  const r = await fetch(`${SB_URL}/storage/v1/object/dish-photos/${path}`, {
    method: 'POST',
    headers: { apikey: SB_KEY, Authorization: `Bearer ${await adminToken()}`, 'Content-Type': type },
    body: blob,
  })
  if (!r.ok) throw new Error('Photo upload failed. Please try again.')
  return `${SB_URL}/storage/v1/object/public/dish-photos/${path}`
}

const fieldCls = 'w-full rounded-xl border border-gold/30 bg-ink px-3 py-2 text-paper placeholder:text-paper/40 focus:border-gold focus:outline-none'
const smallBtn = 'rounded-full px-4 py-2 text-sm font-bold disabled:opacity-50'

function DishEditor({ dish, categories, onDone, onError }) {
  const isNew = !dish
  const [open, setOpen] = useState(isNew)
  const [busy, setBusy] = useState(false)
  const blank = { name: '', blurb: '', full: '', half: '', category: categories[0]?.id || '', newCat: '', image: '' }
  const [f, setF] = useState(isNew ? blank : {
    name: dish.name, blurb: dish.blurb || '', full: String(dish.full), half: String(dish.half),
    category: dish.category, newCat: '', image: dish.image || '',
  })
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  async function save() {
    onError('')
    const full = wholeNumber(f.full, 5000), half = wholeNumber(f.half, 5000)
    if (f.name.trim().length < 2) return onError('Dish name is too short.')
    if (full === null || half === null) return onError('Enter both prices as whole rupees, like 80.')
    setBusy(true)
    try {
      let category = f.category
      if (category === '__new') {
        const nm = f.newCat.trim()
        if (nm.length < 2) throw new Error('Enter the new category name.')
        category = slug(nm)
        if (!categories.some((c) => c.id === category)) {
          await adb('categories', { method: 'POST', headers: { Prefer: 'return=minimal' },
            body: JSON.stringify({ id: category, name: nm, symbol: '菜', sort_order: categories.length + 1 }) })
        }
      }
      const body = { name: f.name.trim(), blurb: f.blurb.trim() || null, price_full: full, price_half: half, category_id: category, image_url: f.image || null }
      if (isNew) {
        await adb('products', { method: 'POST', headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({ ...body, id: `${slug(f.name)}-${Math.random().toString(36).slice(2, 6)}`, available: true, sort_order: 100 }) })
        setF(blank)
      } else {
        await patch(`products?id=eq.${dish.id}`, body)
        setOpen(false)
      }
      onDone()
    } catch (e) { onError(e.message) } finally { setBusy(false) }
  }

  async function pickPhoto(e) {
    const file = e.target.files[0]
    if (!file) return
    onError(''); setBusy(true)
    try {
      const url = await uploadImage(file, 'dish', 900, 'image/jpeg')
      setF((x) => ({ ...x, image: url }))
      if (!isNew) { await patch(`products?id=eq.${dish.id}`, { image_url: url }); onDone() }
    } catch (err) { onError(err.message) } finally { setBusy(false) }
  }

  async function remove() {
    if (!window.confirm(`Delete ${dish.name}?`)) return
    try {
      await adb(`products?id=eq.${dish.id}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } })
      onDone()
    } catch (e) {
      onError(/foreign key|violates/i.test(e.message) ? 'This dish has past orders, so it cannot be deleted. Turn it off instead.' : e.message)
    }
  }

  async function toggle(v) {
    try { await patch(`products?id=eq.${dish.id}`, { available: v }); onDone() } catch (e) { onError(e.message) }
  }

  return (
    <div className="rounded-2xl border border-gold/25 bg-[#1d1210] p-4">
      {!isNew && (
        <div className="flex items-center gap-3">
          {dish.image ? <img src={dish.image} alt="" className="h-14 w-14 rounded-lg object-cover" /> : <div className="flex h-14 w-14 items-center justify-center rounded-lg bg-lacquer text-gold">菜</div>}
          <div className="min-w-0 flex-1">
            <div className="truncate font-semibold">{dish.name}</div>
            <div className="text-sm text-paper/60">Full ₹{dish.full} · Half ₹{dish.half}</div>
          </div>
          <Toggle on={dish.available} onChange={toggle} label={`${dish.name} available`} />
        </div>
      )}
      {!isNew && <button onClick={() => setOpen(!open)} className="mt-3 text-sm font-semibold text-gold underline">{open ? 'Close' : 'Edit'}</button>}
      {isNew && <div className="font-display text-lg text-gold">Add a new dish</div>}

      {open && (
        <div className="mt-3 space-y-3">
          <input className={fieldCls} placeholder="Dish name" value={f.name} maxLength={60} onChange={set('name')} />
          <input className={fieldCls} placeholder="Short description (optional)" value={f.blurb} maxLength={120} onChange={set('blurb')} />
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm text-paper/70">Full price ₹<input className={fieldCls} inputMode="numeric" value={f.full} onChange={set('full')} /></label>
            <label className="text-sm text-paper/70">Half price ₹<input className={fieldCls} inputMode="numeric" value={f.half} onChange={set('half')} /></label>
          </div>
          <select className={fieldCls} value={f.category} onChange={set('category')}>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            <option value="__new">+ New category…</option>
          </select>
          {f.category === '__new' && <input className={fieldCls} placeholder="New category name" value={f.newCat} maxLength={40} onChange={set('newCat')} />}
          <div>
            {f.image && <img src={f.image} alt="" className="mb-2 aspect-[4/3] w-40 rounded-lg object-cover" />}
            <label className={`${smallBtn} inline-block cursor-pointer border border-gold/50 text-paper`}>
              {f.image ? 'Change photo' : 'Add photo'}
              <input type="file" accept="image/*" className="hidden" onChange={pickPhoto} />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={save} disabled={busy} className={`${smallBtn} bg-gold text-ink`}>{busy ? 'Please wait…' : isNew ? 'Add dish' : 'Save changes'}</button>
            {!isNew && <button onClick={remove} className={`${smallBtn} border border-red-400/60 text-red-300`}>Delete</button>}
          </div>
        </div>
      )}
    </div>
  )
}

function ShopManager() {
  const [menu, setMenu] = useState(null)
  const [err, setErr] = useState('')
  const [note, setNote] = useState('')
  const [det, setDet] = useState(null)
  const [busy, setBusy] = useState(false)

  async function load() {
    try {
      const m = await loadMenu()
      setMenu(m)
      setDet((prev) => prev || {
        phone: m.settings.phone || FALLBACK.phone, address: m.settings.address || FALLBACK.address,
        upi_id: m.settings.upi_id || FALLBACK.upiId, upi_name: m.settings.upi_name || FALLBACK.upiName,
        rider_fee_flat: String(m.settings.rider_fee_flat ?? 20), rider_fee_per_km: String(m.settings.rider_fee_per_km ?? 5),
        delivery_charge: String(m.settings.delivery_charge ?? 0), min_order: String(m.settings.min_order ?? 0),
        opens_at: String(m.settings.opens_at ?? 11), closes_at: String(m.settings.closes_at ?? 23),
      })
    } catch (e) { setErr(e.message) }
  }
  useEffect(() => { load() }, [])

  async function setAccepting(v) {
    try { await patch('restaurant_settings?id=eq.1', { accepting_orders: v }); load() } catch (e) { setErr(e.message) }
  }

  async function setAutoAccept(v) {
    try { await patch('restaurant_settings?id=eq.1', { auto_accept: v }); load() } catch (e) { setErr(e.message) }
  }

  async function setOnlinePayments(v) {
    if (v && !window.confirm('Turn this ON only after Razorpay keys and the webhook are set up. Turn ON?')) return
    try { await patch('restaurant_settings?id=eq.1', { online_payments: v }); load() } catch (e) { setErr(e.message) }
  }

  async function setRequireLogin(v) {
    if (v && !window.confirm('Turn this ON only after SMS login is set up and tested. If SMS does not work, nobody will be able to order. Turn ON?')) return
    try { await patch('restaurant_settings?id=eq.1', { require_login: v }); load() } catch (e) { setErr(e.message) }
  }

  async function saveDetails() {
    setErr(''); setNote('')
    const dc = wholeNumber(det.delivery_charge, 1000), mo = wholeNumber(det.min_order, 5000)
    const op = wholeNumber(det.opens_at, 23), cl = wholeNumber(det.closes_at, 24)
    if (det.phone.trim().length < 10) return setErr('Enter a valid phone number.')
    if (det.address.trim().length < 10) return setErr('Enter the full address.')
    if (!/^[a-zA-Z0-9._-]{2,}@[a-zA-Z]{2,}$/.test(det.upi_id.trim())) return setErr('Enter a valid UPI ID, like name@bank.')
    if (det.upi_name.trim().length < 2) return setErr('Enter the name to show on UPI payments.')
    const rf = wholeNumber(det.rider_fee_flat, 500), rk = Number(det.rider_fee_per_km)
    if (rf === null || !(rk >= 0 && rk <= 100)) return setErr('Rider fee: flat must be a whole rupee amount and per-km a number from 0 to 100.')
    if (dc === null || mo === null) return setErr('Delivery charge and minimum order must be whole rupees.')
    if (op === null || cl === null || cl <= op) return setErr('Opening hour must be before closing hour (use 0–23 and 1–24).')
    setBusy(true)
    try {
      await patch('restaurant_settings?id=eq.1', { phone: det.phone.trim(), address: det.address.trim(), upi_id: det.upi_id.trim(), upi_name: det.upi_name.trim(), rider_fee_flat: rf, rider_fee_per_km: rk, delivery_charge: dc, min_order: mo, opens_at: op, closes_at: cl })
      setNote('Saved.'); load()
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  async function pickLogo(e) {
    const file = e.target.files[0]
    if (!file) return
    setErr(''); setNote(''); setBusy(true)
    try {
      const url = await uploadImage(file, 'logo', 512, 'image/png')
      await patch('restaurant_settings?id=eq.1', { logo_url: url })
      setNote('Logo updated. Refresh the customer page to see it.'); load()
    } catch (er) { setErr(er.message) } finally { setBusy(false) }
  }

  if (!menu || !det) return <p className="mt-6 text-paper/70">{err || 'Loading…'}</p>
  const setD = (k) => (e) => setDet({ ...det, [k]: e.target.value })
  const card = 'mt-5 rounded-2xl border border-gold/25 bg-[#1d1210] p-4'

  return (
    <div className="mt-4">
      {err && <p role="alert" className="mb-3 rounded-xl bg-red-950/50 p-3 text-sm text-red-200">{err}</p>}
      {note && <p className="mb-3 rounded-xl bg-emerald-950/50 p-3 text-sm text-emerald-200">{note}</p>}

      <div className="flex items-center justify-between rounded-2xl border border-gold/25 bg-[#1d1210] p-4">
        <div><div className="font-semibold">Taking orders</div><div className="text-sm text-paper/60">Turn off to stop all new orders.</div></div>
        <Toggle on={menu.settings.accepting_orders !== false} onChange={setAccepting} label="Taking orders" />
      </div>

      <div className="mt-4 flex items-center justify-between rounded-2xl border border-gold/25 bg-[#1d1210] p-4">
        <div><div className="font-semibold">Auto-accept new orders</div><div className="text-sm text-paper/60">Cash orders are accepted at once. UPI orders are accepted as soon as they are marked paid.</div></div>
        <Toggle on={menu.settings.auto_accept === true} onChange={setAutoAccept} label="Auto-accept new orders" />
      </div>

      <div className="mt-4 flex items-center justify-between rounded-2xl border border-gold/25 bg-[#1d1210] p-4">
        <div><div className="font-semibold">Online payments (Razorpay)</div><div className="text-sm text-paper/60">Payment is checked automatically. Needs Razorpay set up.</div></div>
        <Toggle on={menu.settings.online_payments === true} onChange={setOnlinePayments} label="Online payments" />
      </div>

      <div className="mt-4 flex items-center justify-between rounded-2xl border border-gold/25 bg-[#1d1210] p-4">
        <div><div className="font-semibold">Require OTP login</div><div className="text-sm text-paper/60">Customers log in with a mobile OTP before ordering.</div></div>
        <Toggle on={menu.settings.require_login === true} onChange={setRequireLogin} label="Require OTP login" />
      </div>

      <div className={card}>
        <h2 className="font-display text-xl text-gold">Restaurant details</h2>
        <div className="mt-3 space-y-3">
          <input className={fieldCls} placeholder="Phone" value={det.phone} onChange={setD('phone')} />
          <textarea className={fieldCls} rows={2} placeholder="Address" value={det.address} onChange={setD('address')} />
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm text-paper/70">UPI ID<input className={fieldCls} value={det.upi_id} onChange={setD('upi_id')} /></label>
            <label className="text-sm text-paper/70">UPI name<input className={fieldCls} value={det.upi_name} onChange={setD('upi_name')} /></label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm text-paper/70">Delivery charge ₹<input className={fieldCls} inputMode="numeric" value={det.delivery_charge} onChange={setD('delivery_charge')} /></label>
            <label className="text-sm text-paper/70">Minimum order ₹<input className={fieldCls} inputMode="numeric" value={det.min_order} onChange={setD('min_order')} /></label>
            <label className="text-sm text-paper/70">Opens at (0–23)<input className={fieldCls} inputMode="numeric" value={det.opens_at} onChange={setD('opens_at')} /></label>
            <label className="text-sm text-paper/70">Closes at (1–24)<input className={fieldCls} inputMode="numeric" value={det.closes_at} onChange={setD('closes_at')} /></label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm text-paper/70">Rider pay per delivery ₹<input className={fieldCls} inputMode="numeric" value={det.rider_fee_flat} onChange={setD('rider_fee_flat')} /></label>
            <label className="text-sm text-paper/70">Rider pay per km ₹<input className={fieldCls} inputMode="decimal" value={det.rider_fee_per_km} onChange={setD('rider_fee_per_km')} /></label>
          </div>
          <button onClick={saveDetails} disabled={busy} className={`${smallBtn} bg-gold text-ink`}>Save details</button>
        </div>
      </div>

      <DeliveryAreaCard settings={menu.settings} reload={load} setErr={setErr} setNote={setNote} />

      <div className={card}>
        <h2 className="font-display text-xl text-gold">Logo</h2>
        <div className="mt-3 flex items-center gap-4">
          <LogoMark url={menu.settings.logo_url} className="h-16 w-16" textClass="text-2xl" />
          <label className={`${smallBtn} cursor-pointer border border-gold/50 text-paper`}>
            Upload logo
            <input type="file" accept="image/*" className="hidden" onChange={pickLogo} />
          </label>
        </div>
      </div>

      <h2 className="mt-6 font-display text-xl text-gold">Dishes</h2>
      <div className="mt-3 space-y-3">
        {menu.dishes.map((d) => <DishEditor key={d.id + d.name + d.full + d.half + (d.image || '')} dish={d} categories={menu.categories} onDone={load} onError={setErr} />)}
        <DishEditor key={'new' + menu.dishes.length} dish={null} categories={menu.categories} onDone={load} onError={setErr} />
      </div>
    </div>
  )
}


function DeliveryAreaCard({ settings, reload, setErr, setNote }) {
  const [km, setKm] = useState(String(settings.delivery_radius_km ?? 5))
  const has = settings.shop_lat != null && settings.shop_lng != null
  function saveHere() {
    setErr(''); setNote('')
    if (!navigator.geolocation) return setErr('Location is not available on this phone.')
    navigator.geolocation.getCurrentPosition(
      async (p) => {
        try { await patch('restaurant_settings?id=eq.1', { shop_lat: p.coords.latitude, shop_lng: p.coords.longitude }); setNote('Shop location saved.'); reload() } catch (e) { setErr(e.message) }
      },
      () => setErr('Could not get the location. Please allow location access.'),
      { enableHighAccuracy: true, timeout: 15000 }
    )
  }
  async function saveKm() {
    setErr(''); setNote('')
    const n = Number(km)
    if (!(n > 0 && n <= 50)) return setErr('Enter a distance between 1 and 50 km.')
    try { await patch('restaurant_settings?id=eq.1', { delivery_radius_km: n }); setNote('Delivery distance saved.'); reload() } catch (e) { setErr(e.message) }
  }
  return (
    <div className="mt-5 rounded-2xl border border-gold/25 bg-[#1d1210] p-4">
      <h2 className="font-display text-xl text-gold">Delivery area</h2>
      <p className="mt-2 text-sm text-paper/70">{has ? 'Shop location is set.' : 'Shop location is not set, so delivery is allowed everywhere.'} Stand inside the shop and tap the button.</p>
      <button onClick={saveHere} className={`${smallBtn} mt-3 border border-gold/50 text-paper`}>{has ? 'Update shop location (use my location now)' : 'Set shop location (use my location now)'}</button>
      <div className="mt-4 flex items-end gap-3">
        <label className="flex-1 text-sm text-paper/70">Deliver within (km)<input className={fieldCls} inputMode="decimal" value={km} onChange={(e) => setKm(e.target.value)} /></label>
        <button onClick={saveKm} className={`${smallBtn} bg-gold text-ink`}>Save</button>
      </div>
    </div>
  )
}

function TeamManager() {
  const [riders, setRiders] = useState(null)
  const [admins, setAdmins] = useState(null)
  const [sum, setSum] = useState({})
  const [err, setErr] = useState('')
  const [f, setF] = useState({ name: '', email: '', phone: '', adminEmail: '' })
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  async function load() {
    try { setRiders(await adb('riders?select=*&order=created_at')); setAdmins(await adb('admin_emails?select=*&order=email')) } catch (e) { setErr(e.message) }
    try {
      const rows = await adb('rpc/admin_rider_summary', { method: 'POST', body: '{}' })
      setSum(Object.fromEntries(rows.map((x) => [x.rider_id, x])))
    } catch { /* summary needs the latest SQL */ }
  }
  useEffect(() => { load() }, [])
  const okEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)
  async function addRider() {
    setErr('')
    const email = f.email.trim().toLowerCase()
    if (f.name.trim().length < 2) return setErr('Enter the rider name.')
    if (!okEmail(email)) return setErr('Enter the rider Gmail address.')
    try {
      await adb('riders', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ name: f.name.trim(), email, phone: f.phone.trim() || null }) })
      setF({ ...f, name: '', email: '', phone: '' }); load()
    } catch (e) { setErr(/duplicate|unique/i.test(e.message) ? 'This email is already added.' : e.message) }
  }
  async function addAdmin() {
    setErr('')
    const email = f.adminEmail.trim().toLowerCase()
    if (!okEmail(email)) return setErr('Enter a valid Gmail address.')
    try {
      await adb('admin_emails', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ email }) })
      setF({ ...f, adminEmail: '' }); load()
    } catch (e) { setErr(/duplicate|unique/i.test(e.message) ? 'This email is already added.' : e.message) }
  }
  async function del(path, label) {
    if (!window.confirm(`Remove ${label}?`)) return
    try { await adb(path, { method: 'DELETE', headers: { Prefer: 'return=minimal' } }); load() } catch (e) { setErr(e.message) }
  }
  const card = 'mt-5 rounded-2xl border border-gold/25 bg-[#1d1210] p-4'
  if (!riders || !admins) return <p className="mt-6 text-paper/70">{err || 'Loading…'}</p>
  return (
    <div className="mt-4">
      {err && <p role="alert" className="mb-3 rounded-xl bg-red-950/50 p-3 text-sm text-red-200">{err}</p>}
      <div className={card}>
        <h2 className="font-display text-xl text-gold">Delivery riders</h2>
        <p className="mt-1 text-sm text-paper/60">Riders sign in with this Gmail at /rider.html</p>
        <div className="mt-3 space-y-3">
          {riders.length === 0 && <p className="text-sm text-paper/60">No riders yet.</p>}
          {riders.map((r) => (
            <div key={r.id} className="flex items-center gap-3 rounded-xl border border-gold/20 p-3">
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{r.name}</div>
                <div className="truncate text-sm text-paper/60">{r.email}{r.phone ? ` · ${r.phone}` : ''}</div>
                {sum[r.id] && (
                  <div className="mt-1 text-xs text-paper/70">
                    <span className={sum[r.id].online ? 'font-bold text-emerald-300' : 'text-paper/50'}>{sum[r.id].online ? 'Online' : 'Offline'}</span>
                    {' · '}{sum[r.id].deliveries} deliveries · earned ₹{sum[r.id].earning} · cash held ₹{sum[r.id].cash}
                    {sum[r.id].deliveries > 0 && (
                      <button onClick={async () => {
                        const net = sum[r.id].cash - sum[r.id].earning
                        if (!window.confirm(`Settle ${r.name}? Rider earned ₹${sum[r.id].earning} and holds ₹${sum[r.id].cash} cash. ${net >= 0 ? `Rider gives you ₹${net}.` : `You give the rider ₹${-net}.`}`)) return
                        try { await adb('rpc/admin_settle_rider', { method: 'POST', body: JSON.stringify({ p_rider: r.id }) }); load() } catch (e) { setErr(e.message) }
                      }} className="ml-2 font-bold text-gold underline">Settle</button>
                    )}
                  </div>
                )}
              </div>
              <Toggle on={r.active} onChange={async (v) => { try { await patch(`riders?id=eq.${r.id}`, { active: v }); load() } catch (e) { setErr(e.message) } }} label={`${r.name} active`} />
              <button onClick={() => del(`riders?id=eq.${r.id}`, r.name)} className="text-sm font-semibold text-red-300">Remove</button>
            </div>
          ))}
        </div>
        <div className="mt-4 space-y-2">
          <input className={fieldCls} placeholder="Rider name" value={f.name} maxLength={60} onChange={set('name')} />
          <input className={fieldCls} placeholder="Rider Gmail" value={f.email} onChange={set('email')} />
          <input className={fieldCls} inputMode="numeric" placeholder="Rider phone (optional)" maxLength={10} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value.replace(/\D/g, '') })} />
          <button onClick={addRider} className={`${smallBtn} bg-gold text-ink`}>Add rider</button>
        </div>
      </div>
      <div className={card}>
        <h2 className="font-display text-xl text-gold">Admin Gmail accounts</h2>
        <p className="mt-1 text-sm text-paper/60">These Gmail accounts can open the admin panel with Google sign-in.</p>
        <div className="mt-3 space-y-2">
          {admins.map((a) => (
            <div key={a.email} className="flex items-center justify-between gap-3 rounded-xl border border-gold/20 p-3">
              <span className="truncate">{a.email}</span>
              <button onClick={() => del(`admin_emails?email=eq.${encodeURIComponent(a.email)}`, a.email)} className="text-sm font-semibold text-red-300">Remove</button>
            </div>
          ))}
        </div>
        <div className="mt-3 flex gap-2">
          <input className={fieldCls} placeholder="Gmail address" value={f.adminEmail} onChange={set('adminEmail')} />
          <button onClick={addAdmin} className={`${smallBtn} bg-gold text-ink`}>Add</button>
        </div>
      </div>
    </div>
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
      let rows
      try { rows = await adb('orders?select=*,order_items(*),riders(name,phone)&order=created_at.desc&limit=60') }
      catch { rows = await adb('orders?select=*,order_items(*)&order=created_at.desc&limit=60') }
      const freshNew = rows.some((o) => seen.current && !seen.current.has(o.id))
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
        <p className="rounded-xl bg-red-950/50 p-4 text-red-200">This account is not an admin account. Ask the owner to add your Gmail under Admin → Team.</p>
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
        {tabBtn('team', 'Team')}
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

      {tab === 'shop' && <ShopManager />}
      {tab === 'team' && <TeamManager />}
    </div>
  )
}

function RiderCard({ o, fee, near, onTake, onDeliver }) {
  const maps = o.lat != null
    ? `https://www.google.com/maps/dir/?api=1&destination=${o.lat},${o.lng}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(o.address || '')}`
  const cashDue = o.payment_method === 'cash' && o.payment_status !== 'paid'
  const earn = o.status === 'completed' ? o.earning : fee
  return (
    <article className="rounded-2xl border border-gold/25 bg-[#1d1210] p-4">
      <div className="flex items-start justify-between">
        <div className="font-display text-2xl text-gold">#{o.order_no}</div>
        <div className="text-right">
          <div className="font-display text-xl text-paper">₹{o.total}</div>
          <div className={`text-xs font-bold ${cashDue ? 'text-amber-300' : 'text-emerald-300'}`}>
            {cashDue ? 'Collect cash' : o.payment_status === 'paid' ? 'Already paid' : 'Payment pending'}
          </div>
        </div>
      </div>
      {earn != null && <div className="mt-1 text-sm font-semibold text-emerald-300">You earn ₹{earn}</div>}
      {near && <div className="text-xs text-paper/60">{near.km.toFixed(1)} km from {near.label}</div>}
      <div className="mt-2 text-paper">{o.customer_name}</div>
      <div className="mt-1 text-sm text-paper/80">{o.address}{o.landmark ? ` (Landmark: ${o.landmark})` : ''}</div>
      <ul className="mt-3 space-y-1 border-t border-gold/20 pt-3 text-sm">
        {o.items.map((i, k) => <li key={k}>{i.qty} × {i.name} <span className="capitalize text-paper/60">({i.size})</span></li>)}
      </ul>
      <div className="mt-3 flex flex-wrap gap-2">
        <a href={`tel:${o.customer_phone}`} className="rounded-full border border-gold/50 px-4 py-2 text-sm font-bold text-gold">Call customer</a>
        {o.status === 'ready' && <a href={maps} target="_blank" rel="noreferrer" className="rounded-full border border-gold/50 px-4 py-2 text-sm font-bold text-gold">Open map</a>}
        {o.status === 'ready' && !o.mine && <button onClick={() => onTake(o)} className="rounded-full bg-gold px-4 py-2 text-sm font-bold text-ink">Accept order</button>}
        {o.status === 'ready' && o.mine && <button onClick={() => onDeliver(o)} className="rounded-full bg-emerald-600 px-4 py-2 text-sm font-bold text-white">Delivered</button>}
      </div>
    </article>
  )
}

function Rider() {
  const [phase, setPhase] = useState('checking')
  const [tab, setTab] = useState('mine')
  const [orders, setOrders] = useState([])
  const [error, setError] = useState('')
  const [sound, setSound] = useState(false)
  const [online, setOnline] = useState(false)
  const [auto, setAuto] = useState(() => localStorage.getItem('dragon-rider-auto') === '1')
  const [cfg, setCfg] = useState({})
  const [sum, setSum] = useState(null)
  const seen = useRef(null)
  const audio = useRef(null)
  const posRef = useRef(null)
  const onlineRef = useRef(false)
  const autoRef = useRef(auto)
  const cfgRef = useRef({})
  const lastDrop = useRef(null)
  const busy = useRef(false)
  const wake = useRef(null)

  async function check() {
    setPhase('checking')
    try { setPhase((await adb('rpc/is_rider', { method: 'POST', body: '{}' })) === true ? 'ready' : 'denied') }
    catch { localStorage.removeItem(ADMIN_KEY); setPhase('login') }
  }
  useEffect(() => { if (localStorage.getItem(ADMIN_KEY)) check(); else setPhase('login') }, [])
  useEffect(() => { autoRef.current = auto; localStorage.setItem('dragon-rider-auto', auto ? '1' : '0') }, [auto])

  function beep() {
    const ctx = audio.current
    if (!ctx) return
    ;[0, 0.3, 0.6].forEach((t) => {
      const o = ctx.createOscillator(); const g = ctx.createGain()
      o.frequency.value = 880; o.connect(g); g.connect(ctx.destination); g.gain.value = 0.25
      o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.18)
    })
  }
  function enableSound() {
    const C = window.AudioContext || window.webkitAudioContext
    if (!C) return
    audio.current = audio.current || new C()
    audio.current.resume(); setSound(true); beep()
  }

  async function ping(flag) {
    const p = posRef.current
    if (!p) return
    try { await adb('rpc/rider_ping', { method: 'POST', body: JSON.stringify({ p_lat: p.lat, p_lng: p.lng, p_online: flag }) }) } catch (e) { setError(e.message) }
  }

  function goOnline() {
    setError('')
    if (!navigator.geolocation) return setError('Location is not available on this phone.')
    navigator.geolocation.getCurrentPosition(
      (p) => { posRef.current = { lat: p.coords.latitude, lng: p.coords.longitude }; onlineRef.current = true; setOnline(true); ping(true) },
      () => setError('Please allow location access to go online.'),
      { enableHighAccuracy: true, timeout: 20000 }
    )
  }
  function goOffline() { onlineRef.current = false; setOnline(false); ping(false) }

  // While online: follow the phone location, tell the server every 10 seconds, keep the screen awake.
  useEffect(() => {
    if (!online) return
    const id = navigator.geolocation.watchPosition(
      (p) => { posRef.current = { lat: p.coords.latitude, lng: p.coords.longitude } },
      () => {}, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 })
    const t = setInterval(() => ping(true), 10000)
    const lock = async () => { try { if (navigator.wakeLock && document.visibilityState === 'visible') wake.current = await navigator.wakeLock.request('screen') } catch { /* optional */ } }
    lock()
    document.addEventListener('visibilitychange', lock)
    return () => { navigator.geolocation.clearWatch(id); clearInterval(t); document.removeEventListener('visibilitychange', lock); try { wake.current && wake.current.release() } catch { /* ignore */ } }
  }, [online])

  async function loadExtras() {
    try {
      const c = (await sb('restaurant_settings?select=shop_lat,shop_lng,rider_fee_flat,rider_fee_per_km&id=eq.1'))[0] || {}
      setCfg(c); cfgRef.current = c
    } catch { /* optional */ }
    try { setSum(await adb('rpc/rider_summary', { method: 'POST', body: '{}' })) } catch { /* needs latest SQL */ }
  }

  const feeOf = (o) => {
    const c = cfgRef.current
    const km = c.shop_lat != null && o.lat != null ? haversineKm(c.shop_lat, c.shop_lng, o.lat, o.lng) : 0
    return Math.round((c.rider_fee_flat || 0) + (c.rider_fee_per_km || 0) * km)
  }
  // Reference points: where the rider is already going, or where the last delivery was dropped.
  const refsOf = (rows) => {
    const mineNow = rows.filter((o) => o.mine && o.status === 'ready' && o.lat != null).map((o) => ({ lat: o.lat, lng: o.lng, label: 'your current drop' }))
    if (mineNow.length) return mineNow
    return lastDrop.current ? [{ ...lastDrop.current, label: 'your last drop' }] : []
  }
  const nearOf = (o, refs) => {
    if (!refs.length || o.lat == null) return null
    let best = null
    for (const r of refs) { const d = haversineKm(r.lat, r.lng, o.lat, o.lng); if (best === null || d < best.km) best = { km: d, label: r.label } }
    return best
  }

  async function take(o, silent) {
    if (busy.current) return
    busy.current = true
    try { await adb('rpc/rider_take', { method: 'POST', body: JSON.stringify({ p_order_no: o.order_no }) }); if (!silent) setTab('mine'); await refresh(true) }
    catch (e) { if (!silent) setError(e.message) }
    finally { busy.current = false }
  }

  async function refresh(skipAuto) {
    try {
      const rows = await adb('rpc/rider_orders', { method: 'POST', body: '{}' })
      const fresh = rows.some((o) => !o.mine && seen.current && !seen.current.has(o.order_no))
      seen.current = new Set(rows.map((o) => o.order_no))
      if (fresh) beep()
      setOrders(rows); setError('')
      if (!skipAuto && autoRef.current && onlineRef.current && !busy.current) {
        const refs = refsOf(rows)
        const active = rows.filter((o) => o.mine && o.status === 'ready').length
        const avail = rows.filter((o) => !o.mine && o.status === 'ready')
          .map((o) => ({ o, n: nearOf(o, refs) }))
          .sort((x, y) => (x.n ? x.n.km : 0) - (y.n ? y.n.km : 0) || x.o.created_at.localeCompare(y.o.created_at))
        if (active < 2 && avail.length) {
          const pick = avail[0]
          if (active === 0 || (pick.n && pick.n.km <= 4)) take(pick.o, true)
        }
      }
    } catch (e) { setError(e.message) }
  }
  useEffect(() => {
    if (phase !== 'ready') return
    loadExtras(); refresh()
    const t = setInterval(() => { refresh(); }, 10000)
    return () => clearInterval(t)
  }, [phase])

  async function deliver(o) {
    const cashDue = o.payment_method === 'cash' && o.payment_status !== 'paid'
    if (!window.confirm(cashDue ? `Did you receive ₹${o.total} cash for order #${o.order_no}?` : `Mark order #${o.order_no} as delivered?`)) return
    try {
      await adb('rpc/rider_deliver', { method: 'POST', body: JSON.stringify({ p_order_no: o.order_no, p_cash: cashDue }) })
      if (o.lat != null) lastDrop.current = { lat: o.lat, lng: o.lng }
      setTab('new'); await refresh(); loadExtras()
    } catch (e) { setError(e.message) }
  }
  function logout() { if (onlineRef.current) goOffline(); localStorage.removeItem(ADMIN_KEY); setPhase('login'); setOrders([]); seen.current = null }

  if (phase === 'checking') return <p className="p-8 text-paper/70">Checking…</p>
  if (phase === 'login') return <AdminLogin role="rider" onLoggedIn={check} />
  if (phase === 'denied') {
    return (
      <div className="mx-auto max-w-sm px-4 py-16">
        <p className="rounded-xl bg-red-950/50 p-4 text-red-200">This account is not a rider account. Ask the owner to add your Gmail under Admin → Team.</p>
        <button onClick={logout} className="mt-4 rounded-full border border-gold/40 px-5 py-2 font-semibold">Log out</button>
      </div>
    )
  }
  const refs = refsOf(orders)
  const mine = orders.filter((o) => o.mine && o.status === 'ready')
  const done = orders.filter((o) => o.mine && o.status === 'completed')
  const available = orders.filter((o) => !o.mine && o.status === 'ready')
    .map((o) => ({ o, n: nearOf(o, refs) }))
    .sort((x, y) => (x.n ? x.n.km : 0) - (y.n ? y.n.km : 0) || x.o.created_at.localeCompare(y.o.created_at))
  const tb = (id, label) => <button onClick={() => setTab(id)} className={`rounded-full px-4 py-2 text-sm font-bold ${tab === id ? 'bg-gold text-ink' : 'border border-gold/40 text-paper/80'}`}>{label}</button>
  return (
    <div className="mx-auto max-w-2xl px-4 py-6">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl text-gold">Dragon Chinese · Rider</h1>
        <button onClick={logout} className="text-sm font-semibold text-paper/70 underline">Log out</button>
      </div>

      <div className="mt-4 flex items-center justify-between rounded-2xl border border-gold/25 bg-[#1d1210] p-4">
        <div>
          <div className="font-semibold">{online ? 'You are online' : 'You are offline'}</div>
          <div className="text-xs text-paper/60">{online ? 'Customers can see your live location on their delivery. Keep this screen open.' : 'Go online to accept orders.'}</div>
        </div>
        <Toggle on={online} onChange={(v) => (v ? goOnline() : goOffline())} label="Online" />
      </div>
      <div className="mt-3 flex items-center justify-between rounded-2xl border border-gold/25 bg-[#1d1210] p-4">
        <div>
          <div className="font-semibold">Auto-accept nearby orders</div>
          <div className="text-xs text-paper/60">After a delivery, the next order in your area is accepted for you.</div>
        </div>
        <Toggle on={auto} onChange={setAuto} label="Auto-accept nearby orders" />
      </div>

      {sum && (
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          {[['Today', `₹${sum.today_earning}`, `${sum.today_deliveries} deliveries`], ['To receive', `₹${sum.unsettled_earning}`, 'not settled'], ['Cash with you', `₹${sum.cash_held}`, 'give to shop']].map(([a, b, c]) => (
            <div key={a} className="rounded-xl border border-gold/25 bg-[#1d1210] p-3"><div className="text-xs text-paper/60">{a}</div><div className="font-display text-xl text-gold">{b}</div><div className="text-[10px] text-paper/50">{c}</div></div>
          ))}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {tb('mine', `My deliveries (${mine.length})`)}{tb('new', `New (${available.length})`)}{tb('done', 'Done')}
        <button onClick={enableSound} className={`ml-auto rounded-full px-4 py-2 text-sm font-bold ${sound ? 'bg-emerald-600 text-white' : 'border border-gold/40 text-paper/80'}`}>{sound ? 'Sound on' : 'Turn sound on'}</button>
      </div>
      {error && <p role="alert" className="mt-3 rounded-xl bg-red-950/50 p-3 text-sm text-red-200">{error}</p>}
      <div className="mt-4 space-y-4">
        {tab === 'new' && refs.length > 0 && <p className="text-xs text-paper/60">Sorted by distance from {refs[0].label}.</p>}
        {tab === 'mine' && (mine.length === 0 ? <p className="text-paper/70">No active delivery. Check the New tab.</p> : mine.map((o) => <RiderCard key={o.order_no} o={o} fee={feeOf(o)} onTake={take} onDeliver={deliver} />))}
        {tab === 'new' && (available.length === 0 ? <p className="text-paper/70">No new orders right now.</p> : available.map(({ o, n }) => <RiderCard key={o.order_no} o={o} fee={feeOf(o)} near={n} onTake={take} onDeliver={deliver} />))}
        {tab === 'done' && (done.length === 0 ? <p className="text-paper/70">No deliveries finished in the last 12 hours.</p> : done.map((o) => <RiderCard key={o.order_no} o={o} onTake={take} onDeliver={deliver} />))}
      </div>
    </div>
  )
}

function getRoute() {
  const p = window.location.pathname, h = window.location.hash
  if (p.endsWith('/admin.html') || h === '#admin') return 'admin'
  if (p.endsWith('/rider.html') || h === '#rider') return 'rider'
  return 'shop'
}

export default function Root() {
  const [route, setRoute] = useState(() => { consumeOAuthHash(); return getRoute() })
  useEffect(() => {
    const f = () => setRoute(getRoute())
    window.addEventListener('hashchange', f)
    return () => window.removeEventListener('hashchange', f)
  }, [])
  return route === 'admin' ? <Admin /> : route === 'rider' ? <Rider /> : <Shop />
}
