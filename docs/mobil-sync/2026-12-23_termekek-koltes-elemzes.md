# Termékek: költés szerinti szűrés és „mire figyelj” jelzések

- **Dátum:** 2026-12-23
- **Érintett terület:** üzleti logika (új funkció, csak olvas)
- **Mobil teendő szükséges:** nem (csak tájékoztató)

## Mi változott
A webes `/termekek` oldal mostantól a `shopping_statistics` tábla alapján termékenkénti költést is mutat:
- Időszak-választó (30 nap / 90 nap / 6 hónap / 1 év / teljes; alapból 90 nap).
- A táblában új oszlopok: **Költés** (összeg + részesedés %), **Vásárlás** (vásárlási napok száma, ×/hó), **Változás** (az előző, azonos hosszú időszakhoz képest). Rendezés ezek szerint is.
- Összefoglaló a tábla fölött: top 10 költés sávdiagramon, a költés 80%-át adó termékek száma, *Gyakori vásárlás* és *Növekvő költés* listák. A névre kattintva a tábla arra szűr.

Fájlok: `lib/termekKoltes.ts` (logika), `src/components/termekek/koltes-osszefoglalo.tsx`, `app/termekek/page.tsx`.

### Számítási szabályok (ha a mobil ugyanezt akarja mutatni)
- **Termékkulcs:** `lower(trim(product_name))`, a többszörös szóköz egyre cserélve. A boltok összevonva. A `products` sorhoz illesztés kulcsa ehhez a `lower(trim(store_name))` is hozzájön.
- **Időszak:** `shopping_date >= ma − N nap`. Az **előző időszak:** `ma − 2N ≤ shopping_date < ma − N`. Teljes időszaknál nincs előző.
- **Vásárlás db:** az eltérő `shopping_date` napok száma. **Havi érték:** az érték osztva ezzel: `N / 30.44`. Teljes időszaknál a legkorábbi vásárlástól eltelt napokat kell osztani, és az eredmény legalább 1.
- **Pareto:** a költés szerinti csökkenő sorrend eleje, amíg a göngyölített összeg el nem éri a teljes költés 80%-át.
- **Gyakori:** havonta legalább 2 vásárlási nap, **és** a termék a költés szerinti felső 50%-ban van.
- **Növekvő:** az előző időszakban legalább 2000 Ft volt a költés, és a növekedés legalább +25%.
- A lekérdezés lapozva fut (1000-es lapok), mert 90 nap + előző időszak már 1000 sor fölött van.

## Adatbázis / API változás
Nincs. A funkció a meglévő `shopping_statistics` táblát csak olvassa.

## Teendő a mobil appban
Nincs kötelező teendő. Ha a mobil termék- vagy statisztika képernyője hasonló elemzést kap, a fenti szabályokat érdemes átvenni, hogy a két felület ugyanazokat a számokat mutassa.
