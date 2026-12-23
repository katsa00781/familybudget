import { createClient } from '@/lib/utils/supabase/client'

/**
 * Termék-név aliasok (`termek_alias` tábla, migráció 20261223_001).
 *
 * Egy (normalizált) név egy adott boltban melyik termékhez tartozik. Az összevonás
 * (`termekek_osszevonasa` RPC) és a kézi párosítás tölti; az import és a mobil OCR ebből oldja
 * fel a blokkon szereplő nevet, hogy ne jöjjön létre újra duplikált termék.
 */

export type AliasForras = 'osszevonas' | 'kezi_parositas'

export interface TermekAlias {
  alias_kulcs: string
  alias_nev: string
  bolt: string // '' = bármely bolt
  product_id: string
  forras: AliasForras
}

const LAP_MERET = 1000

/**
 * Normalizált névkulcs: kisbetű, magyar ékezetek nélkül, csak [a-z0-9].
 * „Csirkecomb filé” és „Csirkecombfilé” kulcsa egyaránt `csirkecombfile`.
 *
 * MÁSOLAT: az SQL `termek_nev_kulcs()` (migráció 20261223_001) és a mobil app ugyanezt számolja —
 * a szabályt mindhárom helyen együtt kell módosítani!
 */
export function termekNevKulcs(nev: string | null | undefined): string {
  const kicsi = (nev ?? '').toLowerCase()
  let eredmeny = ''
  for (const ch of kicsi) {
    const i = 'áéíóöőúüű'.indexOf(ch)
    eredmeny += i >= 0 ? 'aeiooouuu'[i] : ch
  }
  return eredmeny.replace(/[^a-z0-9]/g, '')
}

const boltKulcs = (bolt: string | null | undefined) => (bolt ?? '').trim()

/** A felhasználó összes aliasa (lapozva). Ha a tábla még nem létezik, üres listát ad. */
export async function aliasokBetoltese(userId: string): Promise<TermekAlias[]> {
  const supabase = createClient()
  const aliasok: TermekAlias[] = []
  for (let tol = 0; ; tol += LAP_MERET) {
    const { data, error } = await supabase
      .from('termek_alias')
      .select('alias_kulcs, alias_nev, bolt, product_id, forras')
      .eq('user_id', userId)
      .order('id', { ascending: true })
      .range(tol, tol + LAP_MERET - 1)
    if (error) {
      // 42P01 / PGRST205: a migráció még nem futott — az alias-feloldás ilyenkor egyszerűen kimarad
      console.warn('termek_alias nem olvasható:', error.message)
      return aliasok
    }
    aliasok.push(...((data ?? []) as TermekAlias[]))
    if (!data || data.length < LAP_MERET) break
  }
  return aliasok
}

/**
 * Név feloldása termék-id-ra: előbb az adott bolt aliasa, aztán a bármely boltra (`''`) szóló.
 * `null`, ha nincs alias.
 */
export function aliasFeloldas(
  nev: string,
  bolt: string | null | undefined,
  aliasok: TermekAlias[]
): string | null {
  const kulcs = termekNevKulcs(nev)
  if (!kulcs) return null
  const b = boltKulcs(bolt)
  const boltos = aliasok.find((a) => a.alias_kulcs === kulcs && a.bolt === b)
  if (boltos) return boltos.product_id
  const altalanos = aliasok.find((a) => a.alias_kulcs === kulcs && a.bolt === '')
  return altalanos?.product_id ?? null
}

/** Alias mentése (upsert a (user, kulcs, bolt) egyedi kulcsra). */
export async function aliasMentes(
  userId: string,
  nev: string,
  bolt: string | null | undefined,
  productId: string,
  forras: AliasForras
): Promise<{ success: boolean; error?: string }> {
  const kulcs = termekNevKulcs(nev)
  if (!kulcs) return { success: false, error: 'Üres név' }
  const supabase = createClient()
  const { error } = await supabase.from('termek_alias').upsert(
    { user_id: userId, alias_kulcs: kulcs, alias_nev: nev.trim(), bolt: boltKulcs(bolt), product_id: productId, forras },
    { onConflict: 'user_id,alias_kulcs,bolt' }
  )
  return error ? { success: false, error: error.message } : { success: true }
}
