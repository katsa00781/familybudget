# Bevételi tervek: felülírás név szerint és törlés

- **Dátum:** 2026-12-20
- **Érintett terület:** üzleti logika
- **Mobil teendő szükséges:** igen

## Mi változott

A bérkalkulátor „Bevételi terv” gombja eddig minden mentéskor új sort szúrt be az `income_plans` táblába, ezért egy hónapból sok azonos nevű terv gyűlt össze. Törölni a felületen nem lehetett.

- **Mentés:** ha a felhasználónak már van azonos nevű terve, a mentés azt frissíti. Több azonos nevű közül a legutóbb létrehozottat (`created_at`). Új sor csak új névnél jön létre. A névegyezésnél a kis-/nagybetű és a fölös szóköz nem számít. A mentett terv továbbra is aktív lesz.
- **Törlés:** a Költségvetés oldalon új „Bevételi tervek törlése” dialógus nyílik, egyenkénti és csoportos törléssel. A „Régebbi példányok kijelölése” minden névből a legújabb és az aktív tervet meghagyja.

Érintett fájlok:
- `lib/bevetelTervek.ts` (új): `mentBevetelTerv()`, `regebbiPeldanyok()`, `torolBevetelTerveket()`
- `src/components/koltsegvetes/bevetel-tervek-dialog.tsx` (új)
- `app/berkalkulator/page.tsx`, `app/koltsegvetes/page.tsx`

## Adatbázis / API változás

Nincs. A meglévő RLS policy engedi a módosítást és a törlést. Az aktív terv törlésekor a `user_preferences.active_income_plan_id` értéke `NULL` lesz (`ON DELETE SET NULL`).

## Teendő a mobil appban

1. **Mentés:** ha a mobil bérkalkulátor is `insert`-tel ment az `income_plans` táblába, vegye át a név szerinti felülírást (`mentBevetelTerv()`), különben onnan továbbra is keletkeznek másolatok.
2. **Hiányzó aktív terv:** kezelje, ha az `active_income_plan_id` `NULL`, vagy ha egy helyben tárolt terv-azonosító már nem létezik.
3. **Opcionális:** a törlés a mobilon is elérhetővé tehető: `supabase.from('income_plans').delete().in('id', idk)`.
