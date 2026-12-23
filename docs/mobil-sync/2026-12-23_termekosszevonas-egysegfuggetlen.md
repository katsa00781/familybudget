# Termékösszevonás: azonos boltban egységtől függetlenül beolvaszt

- **Dátum:** 2026-12-23
- **Érintett terület:** adatbázis (RPC) / üzleti logika
- **Mobil teendő szükséges:** nem (csak tájékoztató; ajánlott javítás lent)

## Mi változott
Hiba volt: a `termekek_osszevonasa()` csak akkor olvasztott be egy sort, ha a bolt, a név **és az egység** is egyezett.
Eltérő egységnél csak átnevezett. Az azonos nevű, de eltérő egységű duplikátumoknál ezért semmi nem történt:
a sorok megmaradtak, és a webes Duplikátum-kereső újra felajánlotta őket. Ilyenek a mérlegelt termékek
(„Csirkecomb filé” `kg` / `1,01 kg` / `1.035 kg`) és a `db` / `csomag` párok.

Mostantól **azonos boltban** az összevonás egységtől függetlenül beolvaszt: a forrás sor törlődik, a hivatkozásai
a megmaradó sorra kerülnek. **Más boltban** változatlan: ha ott már van ilyen nevű sor, abba olvad, egyébként csak átneveződik.
A boltnevek összevetése `btrim`-elt. Eltérő egységnél a forrás ára nem írja felül a megmaradó sor árát.

Webes fájlok: `lib/termekOsszevonas.ts` (`osszevonasElonezet()`), `lib/termekDuplikatum.ts` (a javasolt cél döntetlennél
a számot nem tartalmazó egységű sor), `src/components/termekek/termek-osszevonas-dialog.tsx` (magyarázó szöveg).

## Adatbázis / API változás
Migráció: `supabase/migrations/20261223_002_termekek_osszevonasa_egysegfuggetlen.sql`. A `termekek_osszevonasa()` újradefiniálva,
a be- és kimenet nem változott, az alias-kezelés (`termek_alias`) változatlan. Új tábla vagy oszlop nincs.

## Teendő a mobil appban
- Ha a mobil hívja a `termekek_osszevonasa` RPC-t, nincs teendő, az új viselkedést automatikusan megkapja.
- Ajánlott (a `2026-12-23_termek-alias-duplikatumok.md` mellékmegfigyelése alapján): a mobil OCR a mérlegelt súlyt a
  `products.unit` mezőbe írja („1,01 kg”, „0.630 kg × 399 Ft/kg”). Emiatt vásárlásonként új termék-sor keletkezik, amit most
  utólag kell összevonni. A `products.unit` legyen sima `kg`, a súly csak az ártörténetbe és a statisztikába kerüljön.
