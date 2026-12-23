import { nevHasonlosag } from '@/lib/priceHistory'
import { termekNevKulcs } from '@/lib/termekAlias'
import type { OsszevonhatoTermek } from '@/lib/termekOsszevonas'

/**
 * Duplikált termékek keresése a Termékadatbázisban (UI-független, tiszta függvények).
 *
 * Boltonként csoportosít (a products tábla boltonként külön sort tart):
 *  - **biztos**: azonos normalizált névkulcs (`termekNevKulcs`) ÉS azonos egység — pl.
 *    „Csirkecomb filé” / „Csirkecombfilé”. Ezek egy kattintással összevonhatók.
 *  - **valószínű**: hasonló név (`nevHasonlosag` ≥ küszöb) azonos kiszerelés-számokkal, vagy azonos
 *    kulcs eltérő egységgel. Ezeket egyenként kell jóváhagyni. Az összevonás azonos boltban
 *    egységtől függetlenül beolvaszt (migráció 20261223_002).
 */

export const VALOSZINU_KUSZOB = 0.85
const NEM_DUPLIKATUM_TAROLO = 'termek-nem-duplikatum'

export type CsoportTipus = 'biztos' | 'valoszinu'

export interface DuplikatumCsoport {
  azonosito: string // a tagok id-jaiból, stabil
  tipus: CsoportTipus
  bolt: string
  tagok: OsszevonhatoTermek[] // a javasolt cél az első
  javasoltCelId: string
}

/** A névben szereplő számok (kiszerelés: „60g”, „1kg”, „90”) — eltérő számú nevek nem ugyanazok. */
const szamok = (nev: string) => (termekNevKulcs(nev).match(/\d+/g) ?? []).sort().join(',')

export const parKulcs = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`)

// ---- „Nem duplikátum” jelölések (localStorage, csak webes UI-preferencia) ----

export function nemDuplikatumBetoltes(): Set<string> {
  if (typeof window === 'undefined') return new Set()
  try {
    return new Set(JSON.parse(window.localStorage.getItem(NEM_DUPLIKATUM_TAROLO) ?? '[]') as string[])
  } catch {
    return new Set()
  }
}

export function nemDuplikatumMentes(parok: Set<string>) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(NEM_DUPLIKATUM_TAROLO, JSON.stringify([...parok]))
}

// ---- Csoportosítás ----

/**
 * @param termekek a felhasználó összes terméke
 * @param hasznalat termék kisbetűs neve → ártörténeti bejegyzések száma (`getTermekNevek`)
 * @param nemDuplikatum „Nem duplikátum”-nak jelölt id-párok (`parKulcs`)
 */
export function duplikatumCsoportok(
  termekek: OsszevonhatoTermek[],
  hasznalat: Map<string, number>,
  nemDuplikatum: Set<string> = new Set()
): DuplikatumCsoport[] {
  // Union-find
  const szulo = new Map<string, string>()
  const gyoker = (id: string): string => {
    let g = id
    while (szulo.get(g) !== g) g = szulo.get(g)!
    szulo.set(id, g)
    return g
  }
  const egyesit = (a: string, b: string) => szulo.set(gyoker(a), gyoker(b))
  const biztosEl = new Set<string>() // azon élek gyökerei, amelyek „biztos” párból jöttek

  const boltonkent = new Map<string, OsszevonhatoTermek[]>()
  termekek.forEach((t) => {
    szulo.set(t.id, t.id)
    const bolt = (t.store_name ?? '').trim()
    boltonkent.set(bolt, [...(boltonkent.get(bolt) ?? []), t])
  })

  const parok: { a: string; b: string; biztos: boolean }[] = []
  boltonkent.forEach((lista) => {
    const kulcsok = lista.map((t) => termekNevKulcs(t.name))
    const szamLista = lista.map((t) => szamok(t.name))
    for (let i = 0; i < lista.length; i++) {
      for (let j = i + 1; j < lista.length; j++) {
        const a = lista[i]
        const b = lista[j]
        if (nemDuplikatum.has(parKulcs(a.id, b.id))) continue
        const azonosKulcs = kulcsok[i] !== '' && kulcsok[i] === kulcsok[j]
        if (azonosKulcs) {
          parok.push({ a: a.id, b: b.id, biztos: a.unit === b.unit })
        } else if (szamLista[i] === szamLista[j] && nevHasonlosag(a.name, b.name) >= VALOSZINU_KUSZOB) {
          parok.push({ a: a.id, b: b.id, biztos: false })
        }
      }
    }
  })

  parok.forEach(({ a, b }) => egyesit(a, b))

  // Csoportok összegyűjtése; „biztos” csak akkor, ha a csoport minden éle biztos
  const csoportTagok = new Map<string, OsszevonhatoTermek[]>()
  termekek.forEach((t) => {
    const g = gyoker(t.id)
    csoportTagok.set(g, [...(csoportTagok.get(g) ?? []), t])
  })
  const vanBizonytalan = new Set<string>()
  parok.forEach(({ a, biztos }) => {
    const g = gyoker(a)
    if (biztos) biztosEl.add(g)
    else vanBizonytalan.add(g)
  })

  const hasznalatDb = (t: OsszevonhatoTermek) => hasznalat.get(t.name.toLowerCase()) ?? 0
  const ido = (t: OsszevonhatoTermek) => (t.last_seen_at ? Date.parse(t.last_seen_at) : 0)
  // Mérlegelt súly („1,01 kg”, „0.630 kg × 399 Ft/kg”) helyett az egyszerű egység („kg”) legyen a cél
  const egyszeruEgyseg = (t: OsszevonhatoTermek) => (/\d/.test(t.unit) ? 0 : 1)

  const csoportok: DuplikatumCsoport[] = []
  csoportTagok.forEach((tagok, g) => {
    if (tagok.length < 2) return
    const rendezett = [...tagok].sort(
      (a, b) =>
        hasznalatDb(b) - hasznalatDb(a) ||
        egyszeruEgyseg(b) - egyszeruEgyseg(a) ||
        ido(b) - ido(a) ||
        a.name.localeCompare(b.name, 'hu')
    )
    csoportok.push({
      azonosito: rendezett.map((t) => t.id).sort().join('|'),
      tipus: biztosEl.has(g) && !vanBizonytalan.has(g) ? 'biztos' : 'valoszinu',
      bolt: (rendezett[0].store_name ?? '').trim(),
      tagok: rendezett,
      javasoltCelId: rendezett[0].id,
    })
  })

  return csoportok.sort(
    (a, b) =>
      (a.tipus === 'biztos' ? 0 : 1) - (b.tipus === 'biztos' ? 0 : 1) ||
      a.bolt.localeCompare(b.bolt, 'hu') ||
      a.tagok[0].name.localeCompare(b.tagok[0].name, 'hu')
  )
}
