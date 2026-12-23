'use client'

import { useMemo } from 'react'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { Repeat, TrendingUp, Target } from 'lucide-react'
import { Badge } from '@/src/components/ui/badge'
import {
  gyakoriTermekek,
  novekvoTermekek,
  paretoTermekek,
  PARETO_ARANY,
  type TermekKoltes,
  type TermekKoltesOsszesites,
} from '@/lib/termekKoltes'

const SAV_SZIN = '#0d9488'
const TOP_DB = 10
const LISTA_DB = 5

const forint = (osszeg: number) => `${osszeg.toLocaleString('hu-HU', { maximumFractionDigits: 0 })} Ft`
const tomor = new Intl.NumberFormat('hu-HU', { notation: 'compact', maximumFractionDigits: 1 })
const tizedes = (szam: number) => szam.toLocaleString('hu-HU', { maximumFractionDigits: 1 })

function KoltesTooltip({ active, payload }: { active?: boolean; payload?: { payload: TermekKoltes }[] }) {
  if (!active || !payload?.length) return null
  const t = payload[0].payload
  return (
    <div className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs shadow-md">
      <p className="mb-1.5 font-semibold text-gray-900">{t.nev}</p>
      <p className="flex justify-between gap-6 text-gray-600">Költés <span className="tabular-nums font-semibold text-gray-900">{forint(t.osszKoltes)}</span></p>
      <p className="flex justify-between gap-6 text-gray-600">Részesedés <span className="tabular-nums text-gray-900">{tizedes(t.reszesedes)}%</span></p>
      <p className="flex justify-between gap-6 text-gray-600">Havonta <span className="tabular-nums text-gray-900">{forint(t.havonta)}</span></p>
      <p className="flex justify-between gap-6 text-gray-600">Vásárlás <span className="tabular-nums text-gray-900">{t.vasarlasDb}×</span></p>
    </div>
  )
}

function TermekGomb({ nev, onValaszt }: { nev: string; onValaszt: (nev: string) => void }) {
  return (
    <button
      type="button"
      onClick={() => onValaszt(nev)}
      className="truncate text-left font-medium text-slate-900 hover:text-teal-700 hover:underline"
      title="Szűrés erre a termékre"
    >
      {nev}
    </button>
  )
}

/**
 * „Mire megy el a pénz?” — a Termékek oldal költés-összefoglalója: Pareto top-költés
 * sávdiagram, valamint a gyakran vett és a növekvő költésű termékek listája.
 * A termék nevére kattintva a tábla erre a termékre szűr.
 */
export function KoltesOsszefoglalo({
  osszesites,
  idoszakCimke,
  osszevetheto,
  onTermekValaszt,
}: {
  osszesites: TermekKoltesOsszesites
  idoszakCimke: string
  osszevetheto: boolean
  onTermekValaszt: (nev: string) => void
}) {
  const { termekenkent, osszKoltes } = osszesites
  const pareto = useMemo(() => paretoTermekek(termekenkent), [termekenkent])
  const gyakori = useMemo(() => gyakoriTermekek(termekenkent).slice(0, LISTA_DB), [termekenkent])
  const novekvo = useMemo(() => novekvoTermekek(termekenkent).slice(0, LISTA_DB), [termekenkent])
  const top = useMemo(() => termekenkent.filter((t) => t.osszKoltes > 0).slice(0, TOP_DB), [termekenkent])
  const koltoDb = useMemo(() => termekenkent.filter((t) => t.osszKoltes > 0).length, [termekenkent])

  if (osszKoltes <= 0) {
    return (
      <section className="rounded-3xl border border-slate-200 bg-white p-5 text-sm text-slate-500">
        Ebben az időszakban ({idoszakCimke}) nincs rögzített vásárlás a bevásárlási statisztikában.
      </section>
    )
  }

  return (
    <div className="grid gap-4 xl:grid-cols-5">
      {/* Top költés (Pareto) */}
      <section className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-5 xl:col-span-3">
        <div className="mb-4 flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
            <Target className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h3 className="font-semibold text-slate-900">Mire megy el a legtöbb?</h3>
            <p className="mt-1 text-sm text-slate-500">
              {idoszakCimke}: összesen <span className="font-semibold text-slate-900">{forint(osszKoltes)}</span>.{' '}
              <span className="font-semibold text-slate-900">{pareto.length} termék</span> adja a költés{' '}
              {Math.round(PARETO_ARANY * 100)}%-át ({koltoDb} vásárolt termékből).
            </p>
          </div>
        </div>
        <div style={{ height: Math.max(180, top.length * 32 + 30) }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={top} layout="vertical" margin={{ top: 0, right: 16, bottom: 0, left: 0 }} barCategoryGap={6}>
              <CartesianGrid horizontal={false} stroke="#f1f5f9" />
              <XAxis
                type="number"
                tickFormatter={(v: number) => tomor.format(v)}
                tick={{ fontSize: 11, fill: '#64748b' }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                type="category"
                dataKey="nev"
                width={140}
                tick={{ fontSize: 12, fill: '#334155' }}
                tickFormatter={(v: string) => (v.length > 20 ? `${v.slice(0, 19)}…` : v)}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip content={<KoltesTooltip />} cursor={{ fill: '#f1f5f9' }} />
              <Bar
                dataKey="osszKoltes"
                fill={SAV_SZIN}
                radius={[0, 4, 4, 0]}
                maxBarSize={18}
                className="cursor-pointer"
                onClick={(adat: { payload?: TermekKoltes }) => adat.payload && onTermekValaszt(adat.payload.nev)}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Figyelj ezekre */}
      <section className="space-y-5 rounded-3xl border border-slate-200 bg-white p-4 sm:p-5 xl:col-span-2">
        <div>
          <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Repeat className="h-4 w-4 text-amber-600" aria-hidden="true" />
            Gyakori vásárlás
          </h4>
          {gyakori.length === 0 ? (
            <p className="text-sm text-slate-500">Nincs havonta legalább kétszer vett, jelentős tétel.</p>
          ) : (
            <ul className="space-y-1.5 text-sm">
              {gyakori.map((t) => (
                <li key={t.kulcs} className="flex items-center justify-between gap-3">
                  <TermekGomb nev={t.nev} onValaszt={onTermekValaszt} />
                  <span className="flex shrink-0 items-center gap-2 tabular-nums text-slate-600">
                    <Badge variant="outline">{tizedes(t.vasarlasHavonta)}×/hó</Badge>
                    {forint(t.havonta)}/hó
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-900">
            <TrendingUp className="h-4 w-4 text-rose-600" aria-hidden="true" />
            Növekvő költés
          </h4>
          {!osszevetheto ? (
            <p className="text-sm text-slate-500">Teljes időszaknál nincs mihez viszonyítani — válassz rövidebb időszakot.</p>
          ) : novekvo.length === 0 ? (
            <p className="text-sm text-slate-500">Az előző, azonos hosszú időszakhoz képest egyik termékre sem költöttél érdemben többet.</p>
          ) : (
            <ul className="space-y-1.5 text-sm">
              {novekvo.map((t) => (
                <li key={t.kulcs} className="flex items-center justify-between gap-3">
                  <TermekGomb nev={t.nev} onValaszt={onTermekValaszt} />
                  <span className="flex shrink-0 items-center gap-2 tabular-nums text-slate-600">
                    <Badge variant="outline" className="border-rose-200 text-rose-700">
                      ↑ {Math.round(t.valtozasSzazalek ?? 0)}%
                    </Badge>
                    {forint(t.elozoIdoszakKoltes ?? 0)} → {forint(t.osszKoltes)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  )
}
