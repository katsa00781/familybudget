import { createClient } from '@/lib/utils/supabase/client'

/**
 * Termékenkénti költés-elemzés a Termékek oldalhoz (`/termekek`).
 *
 * Forrás: a `shopping_statistics` tábla (minden vásárolt tétel egy sor, `total_price`-szal).
 * A függvények — a lekérdezés kivételével — tiszták, UI-függetlenek.
 */

// ---- Jelzés-szabályok -------------------------------------------------------

/** A Pareto-halmaz: a költés ekkora hányadát adó legdrágább termékek. */
export const PARETO_ARANY = 0.8
/** Gyakori vásárlás: legalább ennyi vásárlási nap havonta… */
export const GYAKORI_MIN_HAVONTA = 2
/** …és a termék a költés szerinti felső ekkora hányadban van. */
export const GYAKORI_FELSO_HANYAD = 0.5
/** Növekvő költés: az előző időszakban legalább ennyi Ft-ot költöttél rá… */
export const NOVEKVO_MIN_ELOZO = 2000
/** …és legalább ennyi %-kal nőtt a költés. */
export const NOVEKVO_MIN_SZAZALEK = 25

const NAP_PER_HONAP = 30.44
const LAP_MERET = 1000

// ---- Típusok ----------------------------------------------------------------

/** Időszak napokban visszafelé a mai naptól; `null` = teljes időszak. */
export type IdoszakNapok = 30 | 90 | 180 | 365 | null

export interface KoltesSor {
  product_name: string
  store_name: string | null
  product_category: string | null
  quantity: number | null
  total_price: number
  shopping_date: string // YYYY-MM-DD
}

export interface TermekKoltes {
  kulcs: string
  nev: string
  kategoria: string
  osszKoltes: number
  vasarlasDb: number // eltérő vásárlási napok száma
  vasarlasHavonta: number
  havonta: number // Ft / hó
  reszesedes: number // % az időszak teljes költéséből
  utolsoVasarlas: string | null
  elozoIdoszakKoltes: number | null // null, ha nincs összevethető időszak
  valtozasSzazalek: number | null
}

export interface TermekKoltesOsszesites {
  osszKoltes: number
  honapok: number
  /** Boltokat összevonva, költés szerint csökkenő sorrendben. Kulcs: `termekKulcs(név)`. */
  termekenkent: TermekKoltes[]
  /** Boltonként — a `products` sorokhoz illeszthető. Kulcs: `termekBoltKulcs(név, bolt)`. */
  termekBoltonkent: Map<string, TermekKoltes>
}

// ---- Kulcsok ----------------------------------------------------------------

export const termekKulcs = (nev: string) => nev.trim().toLowerCase().replace(/\s+/g, ' ')
export const termekBoltKulcs = (nev: string, bolt: string | null | undefined) =>
  `${termekKulcs(nev)}|${(bolt ?? '').trim().toLowerCase()}`

// ---- Dátumok ----------------------------------------------------------------

const datumKulcs = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Az időszak és az előtte lévő, azonos hosszú összehasonlító időszak határai (YYYY-MM-DD). */
export function idoszakHatarok(napok: IdoszakNapok, ma: Date = new Date()) {
  if (napok === null) return { kezdet: null, elozoKezdet: null }
  const kezdet = new Date(ma)
  kezdet.setDate(kezdet.getDate() - napok)
  const elozoKezdet = new Date(ma)
  elozoKezdet.setDate(elozoKezdet.getDate() - 2 * napok)
  return { kezdet: datumKulcs(kezdet), elozoKezdet: datumKulcs(elozoKezdet) }
}

// ---- Lekérdezés -------------------------------------------------------------

/**
 * A felhasználó `shopping_statistics` sorai a megadott naptól (az összehasonlító időszakkal együtt).
 * Lapozva kér le, mert a Supabase alapból 1000 sornál levágja az eredményt.
 */
export async function lekerTermekKoltesSorok(userId: string, kezdet: string | null): Promise<KoltesSor[]> {
  const supabase = createClient()
  const sorok: KoltesSor[] = []

  for (let tol = 0; ; tol += LAP_MERET) {
    let query = supabase
      .from('shopping_statistics')
      .select('product_name, store_name, product_category, quantity, total_price, shopping_date')
      .eq('user_id', userId)
    if (kezdet) query = query.gte('shopping_date', kezdet)

    const { data, error } = await query
      .order('shopping_date', { ascending: true })
      .order('id', { ascending: true })
      .range(tol, tol + LAP_MERET - 1)

    if (error) throw error
    sorok.push(...((data ?? []) as KoltesSor[]))
    if (!data || data.length < LAP_MERET) break
  }

  return sorok
}

// ---- Összesítés -------------------------------------------------------------

interface Gyujto {
  nev: string
  kategoria: string
  osszKoltes: number
  elozo: number
  napok: Set<string>
  utolso: string | null
}

const ujGyujto = (sor: KoltesSor): Gyujto => ({
  nev: sor.product_name.trim(),
  kategoria: sor.product_category || 'Egyéb',
  osszKoltes: 0,
  elozo: 0,
  napok: new Set(),
  utolso: null,
})

function gyujt(map: Map<string, Gyujto>, kulcs: string, sor: KoltesSor, aktualis: boolean) {
  let g = map.get(kulcs)
  if (!g) {
    g = ujGyujto(sor)
    map.set(kulcs, g)
  }
  const ar = Number(sor.total_price) || 0
  if (aktualis) {
    g.osszKoltes += ar
    g.napok.add(sor.shopping_date)
    if (!g.utolso || sor.shopping_date > g.utolso) g.utolso = sor.shopping_date
  } else {
    g.elozo += ar
  }
}

/**
 * Termékenkénti költés az időszakra. A `sorok` az összehasonlító időszakot is tartalmazhatja
 * (`idoszakHatarok().elozoKezdet`-től); az aktuális időszak előtti sorok csak az
 * `elozoIdoszakKoltes`-be számítanak.
 */
export function osszesitTermekKoltes(
  sorok: KoltesSor[],
  napok: IdoszakNapok,
  ma: Date = new Date()
): TermekKoltesOsszesites {
  const { kezdet } = idoszakHatarok(napok, ma)
  const termekMap = new Map<string, Gyujto>()
  const boltMap = new Map<string, Gyujto>()
  let osszKoltes = 0
  let legkorabbi: string | null = null

  for (const sor of sorok) {
    if (!sor.product_name?.trim()) continue
    const aktualis = kezdet === null || sor.shopping_date >= kezdet
    if (aktualis) {
      osszKoltes += Number(sor.total_price) || 0
      if (!legkorabbi || sor.shopping_date < legkorabbi) legkorabbi = sor.shopping_date
    }
    gyujt(termekMap, termekKulcs(sor.product_name), sor, aktualis)
    gyujt(boltMap, termekBoltKulcs(sor.product_name, sor.store_name), sor, aktualis)
  }

  // Az időszak hossza hónapban; teljes időszaknál a legkorábbi vásárlástól mostanáig.
  const napHossz =
    napok ?? (legkorabbi ? Math.max(1, (ma.getTime() - new Date(legkorabbi).getTime()) / 86_400_000) : NAP_PER_HONAP)
  const honapok = Math.max(1, napHossz / NAP_PER_HONAP)

  const lezar = (kulcs: string, g: Gyujto): TermekKoltes => {
    const elozo = napok === null ? null : g.elozo
    return {
      kulcs,
      nev: g.nev,
      kategoria: g.kategoria,
      osszKoltes: g.osszKoltes,
      vasarlasDb: g.napok.size,
      vasarlasHavonta: g.napok.size / honapok,
      havonta: g.osszKoltes / honapok,
      reszesedes: osszKoltes > 0 ? (g.osszKoltes / osszKoltes) * 100 : 0,
      utolsoVasarlas: g.utolso,
      elozoIdoszakKoltes: elozo,
      valtozasSzazalek: elozo && elozo > 0 ? ((g.osszKoltes - elozo) / elozo) * 100 : null,
    }
  }

  const termekenkent = Array.from(termekMap, ([k, g]) => lezar(k, g))
    .filter((t) => t.osszKoltes > 0 || (t.elozoIdoszakKoltes ?? 0) > 0)
    .sort((a, b) => b.osszKoltes - a.osszKoltes)

  const termekBoltonkent = new Map(Array.from(boltMap, ([k, g]) => [k, lezar(k, g)] as const))

  return { osszKoltes, honapok, termekenkent, termekBoltonkent }
}

// ---- Jelzések ---------------------------------------------------------------

/** A költés szerint csökkenő lista azon eleje, amely a teljes költés `arany`-át adja. */
export function paretoTermekek(lista: TermekKoltes[], arany: number = PARETO_ARANY): TermekKoltes[] {
  const koltok = lista.filter((t) => t.osszKoltes > 0).sort((a, b) => b.osszKoltes - a.osszKoltes)
  const ossz = koltok.reduce((s, t) => s + t.osszKoltes, 0)
  if (ossz <= 0) return []
  const eredmeny: TermekKoltes[] = []
  let futo = 0
  for (const t of koltok) {
    eredmeny.push(t)
    futo += t.osszKoltes
    if (futo >= ossz * arany) break
  }
  return eredmeny
}

/** Gyakran (havonta legalább kétszer) vett termékek a költés szerinti felső felből. */
export function gyakoriTermekek(lista: TermekKoltes[]): TermekKoltes[] {
  const koltok = lista.filter((t) => t.osszKoltes > 0).sort((a, b) => b.osszKoltes - a.osszKoltes)
  const felso = koltok.slice(0, Math.max(1, Math.ceil(koltok.length * GYAKORI_FELSO_HANYAD)))
  return felso
    .filter((t) => t.vasarlasHavonta >= GYAKORI_MIN_HAVONTA)
    .sort((a, b) => b.vasarlasHavonta - a.vasarlasHavonta || b.osszKoltes - a.osszKoltes)
}

/** Az előző, azonos hosszú időszakhoz képest érdemben megnőtt költésű termékek. */
export function novekvoTermekek(lista: TermekKoltes[]): TermekKoltes[] {
  return lista
    .filter(
      (t) =>
        t.valtozasSzazalek !== null &&
        (t.elozoIdoszakKoltes ?? 0) >= NOVEKVO_MIN_ELOZO &&
        t.valtozasSzazalek >= NOVEKVO_MIN_SZAZALEK
    )
    .sort((a, b) => b.osszKoltes - (b.elozoIdoszakKoltes ?? 0) - (a.osszKoltes - (a.elozoIdoszakKoltes ?? 0)))
}
