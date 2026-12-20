// Bevételi tervek (income_plans) kezelése: név szerinti felülírás, duplikátumok, törlés

import { createClient } from '@/lib/utils/supabase/client'

export interface BevetelTervAdat {
  name: string
  description: string | null
  monthly_income: number
  additional_incomes: string
  total_income: number
}

export interface BevetelTervSor {
  id: string
  name: string
  created_at: string
}

/** Összehasonlítható névalak: a kis-/nagybetű és a fölös szóköz nem számít eltérésnek. */
export const normalizaltTervNev = (nev: string): string =>
  nev.trim().replace(/\s+/g, ' ').toLocaleLowerCase('hu-HU')

/**
 * Bevételi terv mentése. Ha a felhasználónak már van ugyanilyen nevű terve,
 * a legutóbb létrehozottat írja felül, különben új sort hoz létre.
 */
export const mentBevetelTerv = async (
  userId: string,
  terv: BevetelTervAdat
): Promise<{ id: string; felulirt: boolean }> => {
  const supabase = createClient()

  const { data: meglevok, error: lekerdezesHiba } = await supabase
    .from('income_plans')
    .select('id, name')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
  if (lekerdezesHiba) throw lekerdezesHiba

  const keresett = normalizaltTervNev(terv.name)
  const meglevo = (meglevok || []).find(sor => normalizaltTervNev(sor.name) === keresett)

  const { data, error } = meglevo
    ? await supabase
        .from('income_plans')
        .update({ ...terv, updated_at: new Date().toISOString() })
        .eq('id', meglevo.id)
        .select('id')
        .single()
    : await supabase
        .from('income_plans')
        .insert([{ ...terv, user_id: userId }])
        .select('id')
        .single()
  if (error) throw error

  return { id: data.id, felulirt: !!meglevo }
}

/**
 * Az azonos nevű tervek régebbi példányainak azonosítói. Nevenként a legutóbb
 * létrehozott példány marad ki belőle, valamint az aktív terv.
 */
export const regebbiPeldanyok = (tervek: BevetelTervSor[], aktivId: string | null): string[] => {
  const latottNevek = new Set<string>()
  return [...tervek]
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .filter(terv => {
      const nev = normalizaltTervNev(terv.name)
      const vanUjabb = latottNevek.has(nev)
      latottNevek.add(nev)
      return vanUjabb && terv.id !== aktivId
    })
    .map(terv => terv.id)
}

/** Bevételi tervek törlése; a ténylegesen törölt sorok azonosítóit adja vissza. */
export const torolBevetelTerveket = async (idk: string[]): Promise<string[]> => {
  if (idk.length === 0) return []
  const supabase = createClient()
  const { data, error } = await supabase
    .from('income_plans')
    .delete()
    .in('id', idk)
    .select('id')
  if (error) throw error
  return (data || []).map(sor => sor.id)
}
