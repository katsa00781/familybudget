'use client'

import { useEffect, useMemo, useState } from 'react'
import { CopyCheck, Merge, Store, X } from 'lucide-react'
import { toast } from 'sonner'
import { getTermekNevek } from '@/lib/priceHistory'
import {
  duplikatumCsoportok,
  nemDuplikatumMentes,
  parKulcs,
  type DuplikatumCsoport,
} from '@/lib/termekDuplikatum'
import {
  osszevonasElonezet,
  termekekOsszevonasaAdatbazisban,
  type OsszevonhatoTermek,
} from '@/lib/termekOsszevonas'
import { Button } from '@/src/components/ui/button'
import { Badge } from '@/src/components/ui/badge'
import { Checkbox } from '@/src/components/ui/checkbox'
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from '@/src/components/ui/dialog'

interface DuplikatumKeresoDialogProps {
  open: boolean
  onClose: () => void
  userId: string | null
  termekek: OsszevonhatoTermek[]
  nemDuplikatum: Set<string>
  setNemDuplikatum: (parok: Set<string>) => void
  /** Minden sikeres összevonás után (a termékek újratöltéséhez) */
  onValtozas: () => Promise<void> | void
}

const ft = (ertek?: number | null) =>
  ertek ? `${Math.round(ertek).toLocaleString('hu-HU')} Ft` : '–'

/** Egy csoport összevonása: a cél megmarad, a bevont tagok beleolvadnak / átneveződnek. */
async function csoportOsszevonasa(cel: OsszevonhatoTermek, forrasok: OsszevonhatoTermek[]) {
  return termekekOsszevonasaAdatbazisban(cel.id, forrasok.map((f) => f.id))
}

function CsoportKartya({
  csoport,
  hasznalat,
  osszesTermek,
  folyamatban,
  onOsszevon,
  onNemDuplikatum,
}: {
  csoport: DuplikatumCsoport
  hasznalat: Map<string, number>
  osszesTermek: OsszevonhatoTermek[]
  folyamatban: boolean
  onOsszevon: (cel: OsszevonhatoTermek, forrasok: OsszevonhatoTermek[]) => void
  onNemDuplikatum: (csoport: DuplikatumCsoport) => void
}) {
  const [celId, setCelId] = useState(csoport.javasoltCelId)
  const [kizart, setKizart] = useState<Set<string>>(new Set())

  const cel = csoport.tagok.find((t) => t.id === celId) ?? csoport.tagok[0]
  const forrasok = csoport.tagok.filter((t) => t.id !== cel.id && !kizart.has(t.id))
  const elonezet = useMemo(
    () => osszevonasElonezet(cel, forrasok, osszesTermek),
    [cel, forrasok, osszesTermek]
  )

  return (
    <div className="rounded-xl border border-gray-200 p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-gray-500">
        <Badge
          variant="outline"
          className={csoport.tipus === 'biztos' ? 'border-emerald-300 text-emerald-700' : 'border-amber-300 text-amber-700'}
        >
          {csoport.tipus === 'biztos' ? 'Biztos' : 'Valószínű'}
        </Badge>
        <span className="flex items-center gap-1"><Store className="h-3 w-3" />{csoport.bolt || 'nincs bolt'}</span>
      </div>
      <ul className="space-y-1.5">
        {csoport.tagok.map((t) => {
          const celE = t.id === cel.id
          const bevonva = !celE && !kizart.has(t.id)
          return (
            <li key={t.id} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name={`cel-${csoport.azonosito}`}
                checked={celE}
                onChange={() => setCelId(t.id)}
                aria-label={`${t.name} legyen a megtartott termék`}
                className="h-4 w-4 accent-teal-600"
              />
              <Checkbox
                checked={celE || bevonva}
                disabled={celE}
                onCheckedChange={(v) => {
                  const uj = new Set(kizart)
                  if (v === true) uj.delete(t.id)
                  else uj.add(t.id)
                  setKizart(uj)
                }}
                aria-label={`${t.name} bevonása`}
              />
              <div className="min-w-0 flex-1">
                <span className={`font-medium ${celE ? 'text-teal-800' : 'text-gray-900'}`}>{t.name}</span>
                <span className="ml-2 text-xs text-gray-500">
                  {ft(t.price)}/{t.unit} · {hasznalat.get(t.name.toLowerCase()) ?? 0} ár-bejegyzés
                </span>
              </div>
              {celE ? (
                <Badge variant="outline" className="shrink-0 text-teal-700">megmarad</Badge>
              ) : bevonva ? (
                <Badge variant="outline" className="shrink-0 text-gray-600">
                  {elonezet[t.id] === 'beolvad' ? 'beolvad' : 'átneveződik'}
                </Badge>
              ) : null}
            </li>
          )
        })}
      </ul>
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <Button variant="ghost" size="sm" disabled={folyamatban} onClick={() => onNemDuplikatum(csoport)}>
          <X className="mr-1 h-4 w-4" />Nem duplikátum
        </Button>
        <Button
          size="sm"
          disabled={folyamatban || forrasok.length === 0}
          onClick={() => onOsszevon(cel, forrasok)}
          className="bg-teal-600 hover:bg-teal-700"
        >
          <Merge className="mr-1 h-4 w-4" />Összevonás ({forrasok.length + 1})
        </Button>
      </div>
    </div>
  )
}

/**
 * Duplikátum-kereső: boltonként csoportosítja az azonos / nagyon hasonló nevű termékeket,
 * és egyenként vagy (a biztos csoportokat) egyszerre vonja össze őket. Minden összevonás
 * a régi nevet aliasként is elmenti (`termek_alias`), így az OCR legközelebb a jó termékhez köt.
 */
export function DuplikatumKeresoDialog({
  open,
  onClose,
  userId,
  termekek,
  nemDuplikatum,
  setNemDuplikatum,
  onValtozas,
}: DuplikatumKeresoDialogProps) {
  const [hasznalat, setHasznalat] = useState<Map<string, number>>(new Map())
  // A javasolt cél a használattól függ — amíg nincs betöltve, nem rajzoljuk ki a csoportokat
  const [betoltve, setBetoltve] = useState(false)
  const [folyamatban, setFolyamatban] = useState(false)

  useEffect(() => {
    if (!open || !userId) return
    setBetoltve(false)
    getTermekNevek(userId).then((nevek) => {
      const m = new Map<string, number>()
      nevek.forEach(({ nev, db }) => m.set(nev.toLowerCase(), (m.get(nev.toLowerCase()) ?? 0) + db))
      setHasznalat(m)
      setBetoltve(true)
    })
  }, [open, userId])

  const csoportok = useMemo(
    () => (open && betoltve ? duplikatumCsoportok(termekek, hasznalat, nemDuplikatum) : []),
    [open, betoltve, termekek, hasznalat, nemDuplikatum]
  )
  const biztosak = csoportok.filter((c) => c.tipus === 'biztos')

  const osszevon = async (cel: OsszevonhatoTermek, forrasok: OsszevonhatoTermek[]) => {
    setFolyamatban(true)
    try {
      const eredmeny = await csoportOsszevonasa(cel, forrasok)
      if (!eredmeny.success) {
        toast.error(`Az összevonás nem sikerült: ${eredmeny.error}`)
        return
      }
      toast.success(`„${cel.name}”: ${forrasok.length} termék összevonva`)
      await onValtozas()
    } finally {
      setFolyamatban(false)
    }
  }

  const osszesBiztosOsszevonasa = async () => {
    setFolyamatban(true)
    let sikeres = 0
    const hibak: string[] = []
    try {
      for (const cs of biztosak) {
        const cel = cs.tagok.find((t) => t.id === cs.javasoltCelId) ?? cs.tagok[0]
        const eredmeny = await csoportOsszevonasa(cel, cs.tagok.filter((t) => t.id !== cel.id))
        if (eredmeny.success) sikeres++
        else hibak.push(`${cel.name}: ${eredmeny.error}`)
      }
      if (sikeres > 0) toast.success(`${sikeres} csoport összevonva`)
      if (hibak.length > 0) toast.error(`${hibak.length} csoport összevonása nem sikerült: ${hibak[0]}`)
      await onValtozas()
    } finally {
      setFolyamatban(false)
    }
  }

  const nemDuplikatumJeloles = (csoport: DuplikatumCsoport) => {
    const uj = new Set(nemDuplikatum)
    const idk = csoport.tagok.map((t) => t.id)
    for (let i = 0; i < idk.length; i++)
      for (let j = i + 1; j < idk.length; j++) uj.add(parKulcs(idk[i], idk[j]))
    nemDuplikatumMentes(uj)
    setNemDuplikatum(uj)
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !folyamatban && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CopyCheck className="h-5 w-5 text-teal-600" />
            Duplikált termékek ({csoportok.length} csoport)
          </DialogTitle>
          <DialogDescription>
            Boltonként az azonos vagy nagyon hasonló nevű termékek. A <b>biztos</b> csoportok csak szóközben,
            írásjelben vagy kis-nagybetűben térnek el. A <b>valószínűeket</b> nézd át: a pipával kiveheted, ami nem
            ugyanaz, a rádiógombbal pedig kiválaszthatod, melyik név maradjon meg. Az összevont régi nevet a
            rendszer megjegyzi, így a blokkbeolvasás legközelebb a megmaradt termékhez köti.
          </DialogDescription>
        </DialogHeader>

        {biztosak.length > 0 && (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-emerald-50 p-3 text-sm">
            <span className="text-emerald-900">{biztosak.length} biztos duplikátum-csoport.</span>
            <Button size="sm" disabled={folyamatban} onClick={osszesBiztosOsszevonasa} className="bg-emerald-600 hover:bg-emerald-700">
              Összes biztos összevonása ({biztosak.length})
            </Button>
          </div>
        )}

        {!betoltve ? (
          <p className="py-8 text-center text-sm text-gray-500">Keresés…</p>
        ) : csoportok.length === 0 ? (
          <p className="py-8 text-center text-sm text-gray-500">Nem találtam duplikált termékeket.</p>
        ) : (
          <div className="space-y-3">
            {csoportok.map((cs) => (
              <CsoportKartya
                key={cs.azonosito}
                csoport={cs}
                hasznalat={hasznalat}
                osszesTermek={termekek}
                folyamatban={folyamatban}
                onOsszevon={osszevon}
                onNemDuplikatum={nemDuplikatumJeloles}
              />
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
