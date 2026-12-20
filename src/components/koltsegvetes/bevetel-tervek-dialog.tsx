'use client'

import { useMemo, useState } from 'react'
import { Copy, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/src/components/ui/badge'
import { Button } from '@/src/components/ui/button'
import { Checkbox } from '@/src/components/ui/checkbox'
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger
} from '@/src/components/ui/dialog'
import { regebbiPeldanyok, torolBevetelTerveket, type BevetelTervSor } from '@/lib/bevetelTervek'

interface Props {
  tervek: (BevetelTervSor & { total_income: number })[]
  aktivId: string | null
  /** Sikeres törlés után hívódik a ténylegesen törölt tervek azonosítóival. */
  onTorolve: (toroltIdk: string[]) => void | Promise<void>
}

export function BevetelTervekDialog({ tervek, aktivId, onTorolve }: Props) {
  const [nyitva, setNyitva] = useState(false)
  const [kijeloltek, setKijeloltek] = useState<string[]>([])
  const [torlesFolyamatban, setTorlesFolyamatban] = useState(false)

  const regebbiek = useMemo(() => regebbiPeldanyok(tervek, aktivId), [tervek, aktivId])

  const nyitasValtas = (ujErtek: boolean) => {
    setNyitva(ujErtek)
    setKijeloltek([])
  }

  const kijelolesValtas = (id: string) => {
    setKijeloltek(elozo => elozo.includes(id) ? elozo.filter(x => x !== id) : [...elozo, id])
  }

  const torles = async (idk: string[]) => {
    const egyetlen = idk.length === 1 ? tervek.find(t => t.id === idk[0]) : undefined
    const kerdes = egyetlen
      ? `Biztosan törlöd ezt a bevételi tervet?\n\n${egyetlen.name}`
      : `Biztosan törölsz ${idk.length} bevételi tervet?`
    const aktivFigyelmeztetes = aktivId && idk.includes(aktivId)
      ? '\n\nAz aktív terv is törlődik, utána válassz másikat.'
      : ''
    if (!confirm(`${kerdes}${aktivFigyelmeztetes}\n\nA törlés nem vonható vissza.`)) return

    setTorlesFolyamatban(true)
    try {
      const toroltek = await torolBevetelTerveket(idk)
      setKijeloltek(elozo => elozo.filter(id => !toroltek.includes(id)))
      if (toroltek.length === idk.length) {
        toast.success(`${toroltek.length} bevételi terv törölve`)
      } else {
        toast.error(`${idk.length} tervből csak ${toroltek.length} törlődött`)
      }
      await onTorolve(toroltek)
    } catch (error) {
      console.error('Hiba a bevételi tervek törlésekor:', error)
      toast.error('Hiba történt a bevételi tervek törlésekor!')
    } finally {
      setTorlesFolyamatban(false)
    }
  }

  return (
    <Dialog open={nyitva} onOpenChange={nyitasValtas}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="rounded-xl" disabled={tervek.length === 0}>
          <Trash2 size={14} />
          Bevételi tervek törlése
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] grid-rows-[auto_auto_minmax(0,1fr)_auto]">
        <DialogHeader>
          <DialogTitle>Bevételi tervek ({tervek.length})</DialogTitle>
          <DialogDescription>
            Jelöld ki a törlendő terveket. A régebbi példányok kijelölésekor minden névből a
            legújabb terv és az aktív terv megmarad.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setKijeloltek(regebbiek)}
            disabled={regebbiek.length === 0 || torlesFolyamatban}
          >
            <Copy size={14} />
            Régebbi példányok kijelölése ({regebbiek.length})
          </Button>
          {kijeloltek.length > 0 && (
            <Button variant="ghost" size="sm" onClick={() => setKijeloltek([])} disabled={torlesFolyamatban}>
              Kijelölés megszüntetése
            </Button>
          )}
        </div>

        <ul className="overflow-y-auto divide-y border rounded-lg">
          {tervek.map(terv => (
            <li key={terv.id} className="flex items-center gap-3 px-3 py-2">
              <Checkbox
                id={`bevetel-terv-${terv.id}`}
                checked={kijeloltek.includes(terv.id)}
                onCheckedChange={() => kijelolesValtas(terv.id)}
                disabled={torlesFolyamatban}
              />
              <label htmlFor={`bevetel-terv-${terv.id}`} className="flex-1 min-w-0 cursor-pointer">
                <span className="flex items-center gap-2 flex-wrap text-sm font-medium">
                  {terv.name}
                  {terv.id === aktivId && (
                    <Badge className="text-xs bg-green-500 text-white border-0 px-2 py-0 h-5">Aktív</Badge>
                  )}
                </span>
                <span className="block text-xs text-gray-500">
                  {new Date(terv.created_at).toLocaleDateString('hu-HU')} – {terv.total_income.toLocaleString('hu-HU')} HUF
                </span>
              </label>
              <Button
                variant="ghost"
                size="icon"
                className="text-red-600 hover:text-red-700 hover:bg-red-50"
                onClick={() => torles([terv.id])}
                disabled={torlesFolyamatban}
                aria-label={`${terv.name} törlése`}
              >
                <Trash2 size={16} />
              </Button>
            </li>
          ))}
        </ul>

        <Button
          variant="destructive"
          onClick={() => torles(kijeloltek)}
          disabled={kijeloltek.length === 0 || torlesFolyamatban}
        >
          <Trash2 size={16} />
          {torlesFolyamatban ? 'Törlés…' : `Kijelöltek törlése (${kijeloltek.length})`}
        </Button>
      </DialogContent>
    </Dialog>
  )
}
