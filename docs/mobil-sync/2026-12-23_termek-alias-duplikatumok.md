# Termék-név aliasok: az OCR ne hozzon létre újra duplikált terméket

- **Dátum:** 2026-12-23
- **Érintett terület:** adatbázis / üzleti logika
- **Mobil teendő szükséges:** igen

## Mi változott
A webes Termékek oldalon új **Duplikátum-kereső** van. Boltonként csoportosítja az azonos vagy nagyon hasonló nevű termékeket,
és összevonja őket (`src/components/termekek/duplikatum-kereso-dialog.tsx`, `lib/termekDuplikatum.ts`).

Az összevonás innentől **tanul**. Minden összevont régi név bekerül a `termek_alias` táblába, és a megmaradt termékre mutat.
A webes JSON import már feloldja ezeket az aliasokat (`lib/termekAlias.ts`). Ha a mobil OCR is használja őket, ugyanaz a blokk-név
nem hoz létre újra külön terméket.

## Adatbázis / API változás
Migráció: `supabase/migrations/20261223_001_termek_alias.sql`.

- **Új tábla: `termek_alias`**

  | oszlop | típus | megjegyzés |
  |---|---|---|
  | `user_id` | uuid | adat-tulajdonos (mint a `products.user_id`, tehát `resolveDataOwnerId`) |
  | `alias_kulcs` | text | `termek_nev_kulcs(név)`, lásd lent |
  | `alias_nev` | text | az eredeti név, megjelenítéshez |
  | `bolt` | text | a bolt neve; `''` = bármely bolt |
  | `product_id` | uuid | → `products.id`, `ON DELETE CASCADE` |
  | `forras` | text | `'osszevonas'` vagy `'kezi_parositas'` |

  - Egyedi kulcs: `(user_id, alias_kulcs, bolt)`, ezért upserthez az `onConflict: 'user_id,alias_kulcs,bolt'` kell.
  - RLS: saját (`auth.uid() = user_id`) és családi (`is_family_peer`) policy-k, ugyanúgy, mint a `products` táblán.
- **Új SQL-függvény: `termek_nev_kulcs(text)`.** Lépései: kisbetű, `áéíóöőúüű` → `aeiooouuu`, majd minden nem `[a-z0-9]` karakter törlése.
  Például „Csirkecomb filé” és „Csirkecombfilé” → `csirkecombfile`.
- **`termekek_osszevonasa()` RPC:** a bemenet nem változott. A kimenetbe új mező került: `alias` (a mentett aliasok száma).
  Mellékhatásként aliasokat ír, és a beolvasztott termékre mutató aliasokat átirányítja a megmaradó termékre.

## Teendő a mobil appban
1. **A névkulcs másolata.** Új függvény kell `termekNevKulcs(nev)` néven, a fenti szabállyal, pontosan azonosan.
   A webes implementáció a `lib/termekAlias.ts` fájlban van. A meglévő `normalizeStrong`-ot ne használd erre, mert az szóközt hagy, és a kulcs nem egyezne.
2. **Aliasok betöltése:** `select alias_kulcs, bolt, product_id from termek_alias where user_id = <dataOwnerId>`.
   A katalógussal együtt, például a `productStore`-ban kell betölteni és cache-elni.
3. **OCR feldolgozás** (`src/app/ocr/processing.tsx`): a `findMatchingProduct` **előtt** meg kell keresni az aliast.
   A kulcs `termekNevKulcs(item.name)`, a bolt `normalizeStoreName(response.store)`. Előbb a pontos boltú aliast kell keresni, utána a `bolt = ''` aliast.
   Találatnál az `existingProductIds[item.name] = alias.product_id`, és a fuzzy keresés kimarad.
4. **Tanulás kézi párosításból** (`src/app/ocr/review.tsx`):
   - A `handlePickProduct` most felülírja az `item.name`-et a katalógus nevével. Az eredeti OCR-nevet meg kell őrizni egy új mezőben, például `ocrName` néven.
   - A `doSave`-ben minden olyan tételnél, ahol a felhasználó kézzel választott terméket, és az OCR-név kulcsa eltér a termék nevének kulcsától,
     upsertelni kell a `termek_alias` táblába: `{ user_id, alias_kulcs: termekNevKulcs(ocrName), alias_nev: ocrName, bolt: store ?? '', product_id, forras: 'kezi_parositas' }`.
5. **Visszafelé kompatibilitás:** a tábla nélkül a mobil változatlanul működik, csak nem használja az aliasokat.
   Ha a lekérdezés hibát ad, mert a migráció még nem futott, az alias-lépést csendben ki kell hagyni.

### Mellékmegfigyelések (nem része ennek a változásnak, de érdemes javítani)
- **Bolt nélküli párosítás:** a `findMatchingProduct` a teljes katalógusban keres, bolttól függetlenül. Ha a blokk Aldis, de a találat a Lidl-es termék,
  akkor a `doSave` a Lidl-es termék árát írja felül az Aldi árával. A katalógust a blokk boltjára kellene szűrni.
- **Mérlegelt termékek:** a mobil a súlyt az egység mezőbe menti (például „1,01 kg”, „0.630 kg × 399 Ft/kg”).
  A `products` egyedi kulcsa `bolt + név + egység`, ezért ugyanabból a mérlegelt termékből vásárlásonként új sor keletkezhet.
  A `products.unit` mezőbe érdemes a sima `kg` egységet írni, a súlyt pedig csak az ártörténetbe és a statisztikába.
