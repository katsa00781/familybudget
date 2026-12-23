'use client'

import { useState, useEffect, useCallback, useMemo } from 'react'
import { createClient } from '@/lib/utils/supabase/client'
import { savePriceHistory } from '@/lib/priceHistory'
import {
  idoszakHatarok,
  lekerTermekKoltesSorok,
  osszesitTermekKoltes,
  termekBoltKulcs,
  type IdoszakNapok,
  type KoltesSor,
  type TermekKoltes,
} from '@/lib/termekKoltes'
import { KoltesOsszefoglalo } from '@/src/components/termekek/koltes-osszefoglalo'
import { DuplikatumKeresoDialog } from '@/src/components/termekek/duplikatum-kereso-dialog'
import { duplikatumCsoportok, nemDuplikatumBetoltes } from '@/lib/termekDuplikatum'
import { aliasFeloldas, aliasokBetoltese } from '@/lib/termekAlias'
import { Checkbox } from '@/src/components/ui/checkbox'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card'
import { Input } from '@/src/components/ui/input'
import { Button } from '@/src/components/ui/button'
import { Badge } from '@/src/components/ui/badge'
import { Textarea } from '@/src/components/ui/textarea'
import {
  Package, Upload, Search, Edit, Trash2, QrCode, Store, Coins, Merge, CopyCheck
} from 'lucide-react'
import { TermekOsszevonasDialog } from '@/src/components/termekek/termek-osszevonas-dialog'
import { toast } from 'sonner'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/src/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/src/components/ui/dialog'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/src/components/ui/table'

interface Product {
  id: string
  user_id: string
  name: string
  brand?: string
  category: string
  store_name?: string
  price?: number
  unit: string
  barcode?: string
  sku?: string
  description?: string
  image_url?: string
  available: boolean
  last_seen_at: string
  created_at: string
  updated_at?: string
}

interface User {
  id: string
  email?: string
}

// Helper function to generate unique IDs
// const generateId = () => Math.random().toString(36).substr(2, 9)

// Kategóriák és egységek
const CATEGORIES = [
  'Tejtermékek', 'Pékáruk', 'Húsok', 'Zöldségek', 'Gyümölcsök', 'Italok', 
  'Fagyasztott', 'Konzervek', 'Tisztítószerek', 'Kozmetikumok', 'Gyógyszer', 'Egyéb'
]

const UNITS = ['db', 'kg', 'g', 'l', 'ml', 'csomag', 'doboz', 'üveg', 'tasak']

const IDOSZAKOK: { ertek: string; napok: IdoszakNapok; cimke: string }[] = [
  { ertek: '30', napok: 30, cimke: 'Utolsó 30 nap' },
  { ertek: '90', napok: 90, cimke: 'Utolsó 90 nap' },
  { ertek: '180', napok: 180, cimke: 'Utolsó 6 hónap' },
  { ertek: '365', napok: 365, cimke: 'Utolsó 1 év' },
  { ertek: 'osszes', napok: null, cimke: 'Teljes időszak' },
]

type Rendezes = 'koltes' | 'gyakorisag' | 'novekedes' | 'legujabb' | 'nev'

const STORES = [
  'Tesco', 'Auchan', 'Spar', 'CBA', 'Reál', 'Penny Market', 'Lidl', 'Aldi', 
  'Metro', 'Interspar', 'Coop', 'Match', 'Egyéb'
]

export default function TermekekPage() {
  const [currentUser, setCurrentUser] = useState<User | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [products, setProducts] = useState<Product[]>([])
  const [migrationWarning, setMigrationWarning] = useState(false)
  
  // Szűrők
  const [searchTerm, setSearchTerm] = useState('')
  const [filterCategory, setFilterCategory] = useState<string>('all')
  const [filterStore, setFilterStore] = useState<string>('all')
  const [idoszak, setIdoszak] = useState<string>('90')
  const [rendezes, setRendezes] = useState<Rendezes>('koltes')
  const [csakVasarolt, setCsakVasarolt] = useState(false)

  // Költés-adat (shopping_statistics) az időszakra + az előző, azonos hosszú időszakra
  const [koltesSorok, setKoltesSorok] = useState<KoltesSor[]>([])
  const [koltesBetoltes, setKoltesBetoltes] = useState(false)

  // A kategória/bolt szűrők a ténylegesen betöltött termékekből származnak, nem a fix
  // CATEGORIES/STORES listából — az OCR (telefonos app) szabad szöveges kategóriát ment
  // (pl. "Zöldség", "ALDI"), ami eltér a kézi felviteli listától, így a fix lista szerinti
  // szűrés eltüntette az OCR-es termékeket.
  const availableCategories = useMemo(
    () =>
      Array.from(new Set(products.map((p) => p.category).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b, 'hu')
      ),
    [products]
  )
  const availableStores = useMemo(
    () =>
      Array.from(
        new Set(products.map((p) => p.store_name).filter((s): s is string => !!s))
      ).sort((a, b) => a.localeCompare(b, 'hu')),
    [products]
  )

  // JSON import
  const [jsonInput, setJsonInput] = useState('')
  const [showJsonDialog, setShowJsonDialog] = useState(false)
  const [editingProduct, setEditingProduct] = useState<Product | null>(null)
  // Összevonás: a megtartandó (cél) termék
  const [osszevonasCel, setOsszevonasCel] = useState<Product | null>(null)
  // Duplikátum-kereső
  const [duplikatumNyitva, setDuplikatumNyitva] = useState(false)
  const [nemDuplikatum, setNemDuplikatum] = useState<Set<string>>(new Set())
  useEffect(() => {
    setNemDuplikatum(nemDuplikatumBetoltes())
  }, [])
  const duplikatumDb = useMemo(
    () => duplikatumCsoportok(products, new Map(), nemDuplikatum).length,
    [products, nemDuplikatum]
  )
  
  const supabase = createClient()

  // Felhasználó betöltése
  useEffect(() => {
    const getUser = async () => {
      const { data: { user } } = await supabase.auth.getUser()
      setCurrentUser(user)
    }
    getUser()
  }, [supabase.auth])

  // Termékek betöltése
  const loadProducts = useCallback(async () => {
    if (!currentUser) return
    
    try {
      const { data, error } = await supabase
        .from('products')
        .select('*')
        .eq('user_id', currentUser.id)
        .order('created_at', { ascending: false })
      
      if (error) {
        // Ellenőrizzük, hogy a tábla létezik-e
        if (error.code === 'PGRST116' || error.message?.includes('does not exist')) {
          console.error('A products tábla nem található. Futtasd le a 006_create_products.sql migration-t!')
          toast.error('A termékadatbázis még nincs beállítva. Futtasd le a migration fájlt a Supabase-ben!')
          setMigrationWarning(true)
          return
        }
        throw error
      }
      
      setProducts(data || [])
    } catch (error) {
      console.error('Hiba a termékek betöltésekor:', error)
      toast.error('Hiba történt a termékek betöltésekor!')
    }
  }, [currentUser, supabase])

  // Betöltés amikor a felhasználó betöltődik
  useEffect(() => {
    if (currentUser) {
      loadProducts()
    }
  }, [currentUser, loadProducts])

  const idoszakAdat = IDOSZAKOK.find((i) => i.ertek === idoszak) ?? IDOSZAKOK[1]

  // Költés-sorok betöltése (időszakváltáskor újra)
  const loadKoltes = useCallback(async () => {
    if (!currentUser) return
    try {
      setKoltesBetoltes(true)
      const { elozoKezdet } = idoszakHatarok(idoszakAdat.napok)
      setKoltesSorok(await lekerTermekKoltesSorok(currentUser.id, elozoKezdet))
    } catch (error) {
      console.error('Hiba a költés-adatok betöltésekor:', error)
      toast.error('Hiba történt a költés-adatok betöltésekor!')
    } finally {
      setKoltesBetoltes(false)
    }
  }, [currentUser, idoszakAdat.napok])

  useEffect(() => {
    loadKoltes()
  }, [loadKoltes])

  const koltesOsszesites = useMemo(
    () => osszesitTermekKoltes(koltesSorok, idoszakAdat.napok),
    [koltesSorok, idoszakAdat.napok]
  )

  const termekKoltese = useCallback(
    (product: Product): TermekKoltes | undefined =>
      koltesOsszesites.termekBoltonkent.get(termekBoltKulcs(product.name, product.store_name)),
    [koltesOsszesites]
  )

  // Szűrés és rendezés
  const filteredProducts = useMemo(() => {
    let filtered = products

    if (searchTerm) {
      const kereses = searchTerm.toLowerCase()
      filtered = filtered.filter(product =>
        product.name.toLowerCase().includes(kereses) ||
        product.brand?.toLowerCase().includes(kereses) ||
        product.barcode?.includes(searchTerm) ||
        product.sku?.toLowerCase().includes(kereses)
      )
    }

    if (filterCategory && filterCategory !== 'all') {
      filtered = filtered.filter(product => product.category === filterCategory)
    }

    if (filterStore && filterStore !== 'all') {
      filtered = filtered.filter(product => product.store_name === filterStore)
    }

    if (csakVasarolt) {
      filtered = filtered.filter(product => (termekKoltese(product)?.osszKoltes ?? 0) > 0)
    }

    const koltes = (p: Product) => termekKoltese(p)?.osszKoltes ?? 0
    const rendezett = [...filtered]
    switch (rendezes) {
      case 'koltes':
        rendezett.sort((a, b) => koltes(b) - koltes(a) || a.name.localeCompare(b.name, 'hu'))
        break
      case 'gyakorisag':
        rendezett.sort(
          (a, b) =>
            (termekKoltese(b)?.vasarlasDb ?? 0) - (termekKoltese(a)?.vasarlasDb ?? 0) || koltes(b) - koltes(a)
        )
        break
      case 'novekedes':
        rendezett.sort(
          (a, b) =>
            (termekKoltese(b)?.valtozasSzazalek ?? -Infinity) - (termekKoltese(a)?.valtozasSzazalek ?? -Infinity) ||
            koltes(b) - koltes(a)
        )
        break
      case 'nev':
        rendezett.sort((a, b) => a.name.localeCompare(b.name, 'hu'))
        break
      case 'legujabb':
        // a betöltés már created_at szerint csökkenő
        break
    }
    return rendezett
  }, [products, searchTerm, filterCategory, filterStore, csakVasarolt, rendezes, termekKoltese])

  // Termék frissítése
  const updateProduct = async (product: Product) => {
    try {
      setIsLoading(true)
      
      const { error } = await supabase
        .from('products')
        .update({
          name: product.name,
          brand: product.brand,
          category: product.category,
          store_name: product.store_name,
          price: product.price,
          unit: product.unit,
          barcode: product.barcode,
          sku: product.sku,
          description: product.description,
          available: product.available
        })
        .eq('id', product.id)

      if (error) throw error

      toast.success('Termék sikeresen frissítve!')
      setEditingProduct(null)
      loadProducts()
    } catch (error) {
      console.error('Hiba a frissítéskor:', error)
      toast.error('Hiba történt a frissítés során!')
    } finally {
      setIsLoading(false)
    }
  }

  // Termék törlése
  const deleteProduct = async (id: string) => {
    if (!confirm('Biztosan törölni szeretnéd ezt a terméket?')) return

    try {
      const { error } = await supabase
        .from('products')
        .delete()
        .eq('id', id)

      if (error) throw error

      toast.success('Termék törölve!')
      loadProducts()
    } catch (error) {
      console.error('Hiba a törlésnél:', error)
      toast.error('Hiba történt a törlés során!')
    }
  }

  // JSON import
  const importFromJson = async () => {
    if (!currentUser) {
      toast.error('A mentéshez be kell jelentkezned!')
      return
    }

    if (!jsonInput.trim()) {
      toast.error('Add meg a JSON adatokat!')
      return
    }

    try {
      setIsLoading(true)
      const jsonData = JSON.parse(jsonInput)
      
      if (!Array.isArray(jsonData)) {
        throw new Error('A JSON-nak tömbnek kell lennie!')
      }

      // Meglévő termékek lekérése duplikáció ellenőrzéshez (id-val együtt a frissítéshez)
      const { data: existingProducts, error: fetchError } = await supabase
        .from('products')
        .select('id, name, brand, barcode, store_name')
        .eq('user_id', currentUser.id)

      if (fetchError) throw fetchError

      // Tanult név-aliasok (termek_alias): a korábban összevont / párosított régi nevek a
      // megmaradt termékre oldódnak fel, így az import nem hoz létre újra duplikátumot.
      const aliasok = await aliasokBetoltese(currentUser.id)
      const termekIdSzerint = new Map((existingProducts ?? []).map((p) => [p.id as string, p]))

      const productsToInsert: Array<{
        user_id: string;
        name: string;
        brand: string | null;
        category: string;
        store_name: string | null;
        price: number | null;
        unit: string;
        barcode: string | null;
        sku: string | null;
        description: string | null;
        available: boolean;
      }> = []
      const productsToUpdate: Array<{
        id: string;
        name: string;
        price: number;
        category: string;
        store_name: string | null;
        unit: string;
      }> = []
      const skippedWithoutPrice: number[] = []
      // Set: egyediség-ellenőrzés (meglévő + import közbeni)
      const existingProductsSet = new Set<string>()
      // Map: normalizált kulcs → meglévő termék ID-ja (frissítéshez)
      const existingProductsIdMap = new Map<string, string>()

      // Minden JSON elemet statisztikába mentünk (duplikáltakat is)
      const allItemsForStats: Array<{
        name: string;
        brand: string | null;
        category: string;
        store_name: string | null;
        price: number | null;
        unit: string;
      }> = []

      // Termék kulcs normalizálása: trim + lowercase
      const normalizeKey = (name: string, brand: string | null) =>
        `${name.trim()}|${(brand || '').trim()}`.toLowerCase()

      // Meglévő termékek indexelése
      existingProducts?.forEach(product => {
        // Vonalkód alapú egyediség (ha van vonalkód)
        if (product.barcode && product.barcode.trim()) {
          const barcodeKey = `barcode:${product.barcode.trim()}`
          existingProductsSet.add(barcodeKey)
          existingProductsIdMap.set(barcodeKey, product.id)
        }
        // Név + márka alapú egyediség
        const key = normalizeKey(product.name, product.brand)
        existingProductsSet.add(key)
        existingProductsIdMap.set(key, product.id)
      })

      jsonData.forEach((item: {
        name?: string;
        termek_neve?: string;
        brand?: string;
        marka?: string;
        category?: string;
        kategoria?: string;
        store_name?: string;
        bolt?: string;
        price?: number;
        ar?: number;
        unit?: string;
        egyseg?: string;
        barcode?: string;
        vonalkod?: string;
        sku?: string;
        termek_kod?: string;
        description?: string;
        leiras?: string;
        available?: boolean;
      }) => {
        const productName = item.name || item.termek_neve
        const productBrand = item.brand || item.marka || null
        const productBarcode = item.barcode || item.vonalkod || null

        if (!productName) {
          skippedWithoutPrice.push(0)
          return
        }

        const productCategory = item.category || item.kategoria || 'Egyéb'
        const productStoreName = item.store_name || item.bolt || null
        const productPrice = item.price || item.ar || null
        const productUnit = item.unit || item.egyseg || 'db'

        // Alias-feloldás: ha a név egy tanult aliasa egy meglévő terméknek, annak a nevét használjuk
        const aliasId = aliasFeloldas(productName, productStoreName, aliasok)
        const aliasTermek = aliasId ? termekIdSzerint.get(aliasId) : undefined
        const kanonikusNev: string = aliasTermek?.name ?? productName

        // ÚJ: MINDEN terméket hozzáadunk a statisztikához (árral rendelkezőket)
        if (productPrice && productPrice > 0) {
          allItemsForStats.push({
            name: kanonikusNev,
            brand: productBrand,
            category: productCategory,
            store_name: productStoreName,
            price: productPrice,
            unit: productUnit
          })
        }

        // Duplikáció ellenőrzés CSAK a products táblához
        let existingId: string | undefined

        // 1. Vonalkód alapú ellenőrzés (ha van)
        if (productBarcode && productBarcode.trim()) {
          const barcodeKey = `barcode:${productBarcode.trim()}`
          if (existingProductsSet.has(barcodeKey)) {
            existingId = existingProductsIdMap.get(barcodeKey)
          }
        }

        // 2. Tanult alias alapján
        if (!existingId && aliasTermek) {
          existingId = aliasTermek.id
        }

        // 3. Név + márka alapú ellenőrzés (ha vonalkód és alias sem talált)
        const nameKey = normalizeKey(productName, productBrand)
        if (!existingId && existingProductsSet.has(nameKey)) {
          existingId = existingProductsIdMap.get(nameKey)
        }

        if (existingId) {
          if (productPrice && productPrice > 0) {
            productsToUpdate.push({
              id: existingId,
              name: kanonikusNev,
              price: productPrice,
              category: productCategory,
              store_name: productStoreName,
              unit: productUnit
            })
          } else {
            skippedWithoutPrice.push(0)
          }
          return
        }

        // Új termék hozzáadása a products táblához
        productsToInsert.push({
          user_id: currentUser.id,
          name: productName,
          brand: productBrand,
          category: productCategory,
          store_name: productStoreName,
          price: productPrice,
          unit: productUnit,
          barcode: productBarcode,
          sku: item.sku || item.termek_kod || null,
          description: item.description || item.leiras || null,
          available: item.available !== undefined ? item.available : true
        })

        // Indexhez hozzáadás, hogy az importon belüli duplikációkat is elkerüljük
        if (productBarcode && productBarcode.trim()) {
          const bk = `barcode:${productBarcode.trim()}`
          existingProductsSet.add(bk)
          // ID még nem ismert (insert után lesz) — csak a Set-be kerül
        }
        existingProductsSet.add(nameKey)
      })

      // Import végrehajtása
      if (productsToInsert.length > 0) {
        const { data: insertedProducts, error } = await supabase
          .from('products')
          .insert(productsToInsert)
          .select()

        if (error) throw error

        // Price history mentése CSAK az új termékekhez (árfigyeléshez)
        if (insertedProducts) {
          const priceHistoryPromises = insertedProducts
            .filter(product => product.price && product.price > 0)
            .map(product => 
              savePriceHistory(
                currentUser.id,
                product.name,
                product.price,
                {
                  productId: product.id,
                  productCategory: product.category,
                  storeName: product.store_name,
                  unit: product.unit,
                  source: 'import',
                  priceDate: new Date().toISOString().split('T')[0]
                }
              )
            );

          await Promise.allSettled(priceHistoryPromises);
        }
      }

      // Meglévő termékek árfrissítése + price history bejegyzés
      // A régi árbejegyzések megmaradnak — ez csak új sort ír a price_history-ba
      if (productsToUpdate.length > 0) {
        const currentDate = new Date().toISOString().split('T')[0]
        const updatePromises = productsToUpdate.map(async (product) => {
          // ID alapú frissítés — nem névegyeztetéssel, hogy biztosan a jó sort érjük el
          await supabase
            .from('products')
            .update({
              price: product.price,
              store_name: product.store_name,
              last_seen_at: new Date().toISOString()
            })
            .eq('id', product.id)

          await savePriceHistory(
            currentUser.id,
            product.name,
            product.price,
            {
              productId: product.id,
              productCategory: product.category,
              storeName: product.store_name ?? undefined,
              unit: product.unit,
              source: 'import',
              priceDate: currentDate
            }
          )
        })
        await Promise.allSettled(updatePromises)
      }

      // Shopping statistics mentése MINDEN JSON elemből (duplikáltakkal együtt)
      if (allItemsForStats.length > 0) {
        const currentDate = new Date().toISOString().split('T')[0]
        
        const shoppingStatsToInsert = allItemsForStats.map(item => ({
          user_id: currentUser.id,
          shopping_date: currentDate,
          product_name: item.name,
          product_category: item.category,
          brand: item.brand,
          store_name: item.store_name,
          quantity: 1,
          unit: item.unit,
          unit_price: item.price,
          total_price: item.price,
          source: 'manual' // Ideiglenes: 'import' nem engedélyezett a CHECK constraint-ben
        }))

        // Statisztikák mentése
        const { error: statsError } = await supabase
          .from('shopping_statistics')
          .insert(shoppingStatsToInsert)

        if (statsError) {
          // Ne állítsuk meg az importot statisztika hiba esetén
          toast.error(`Figyelem: ${allItemsForStats.length} termék importálva, de a statisztika mentése sikertelen.`)
        }
      }

      // Eredmény kijelzése
      let message = ''

      if (productsToInsert.length > 0) {
        message += `${productsToInsert.length} új termék hozzáadva! `
      }
      if (productsToUpdate.length > 0) {
        message += `${productsToUpdate.length} termék ára frissítve! `
      }
      if (allItemsForStats.length > 0) {
        message += `${allItemsForStats.length} termék statisztikába mentve! `
      }
      if (productsToInsert.length === 0 && productsToUpdate.length === 0 && allItemsForStats.length === 0) {
        message = 'Nincs importálható termék árral!'
      }

      toast.success(message)
      setJsonInput('')
      setShowJsonDialog(false)
      loadProducts()
      loadKoltes()
    } catch (error) {
      console.error('Hiba az importáláskor:', error)
      toast.error('Hiba történt az importálás során! Ellenőrizd a JSON formátumot.')
    } finally {
      setIsLoading(false)
    }
  }

  const formatCurrency = (amount: number | null | undefined) => {
    if (!amount) return '-'
    return new Intl.NumberFormat('hu-HU', {
      style: 'currency',
      currency: 'HUF',
      minimumFractionDigits: 0,
    }).format(amount)
  }

  const jsonExample = `[
  {
    "name": "Tej 2,8%",
    "brand": "Parmalat",
    "category": "Tejtermékek",
    "store_name": "Tesco",
    "price": 400,
    "unit": "l",
    "barcode": "1234567890123"
  },
  {
    "name": "Kenyér",
    "brand": "Bakers",
    "category": "Pékáruk", 
    "store_name": "Spar",
    "price": 650,
    "unit": "db"
  }
]`

  return (
    <div className="min-h-screen bg-gradient-to-br from-cyan-400 via-teal-500 to-green-500 p-6">
      <div className="max-w-7xl mx-auto">
        {/* Migration Warning */}
        {migrationWarning && (
          <div className="bg-yellow-100 border-l-4 border-yellow-500 text-yellow-700 p-4 mb-6 rounded-r-lg">
            <div className="flex items-center">
              <div className="flex-shrink-0">
                <svg className="h-5 w-5 text-yellow-500" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                </svg>
              </div>
              <div className="ml-3">
                <p className="font-medium">
                  Adatbázis migration szükséges!
                </p>
                <p className="text-sm">
                  A termékadatbázis működéséhez futtasd le a <code className="bg-yellow-200 px-1 rounded">supabase/migrations/006_create_products.sql</code> fájlt a Supabase SQL Editor-ban.
                </p>
              </div>
              <div className="ml-auto pl-3">
                <button
                  onClick={() => setMigrationWarning(false)}
                  className="inline-flex rounded-md bg-yellow-50 p-1.5 text-yellow-500 hover:bg-yellow-100"
                >
                  <span className="sr-only">Bezárás</span>
                  <svg className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                    <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
                  </svg>
                </button>
              </div>
            </div>
          </div>
        )}
        
        {/* Header */}
        <div className="text-white mb-6">
          <div className="flex items-center gap-3 mb-4">
            <Package className="text-white" size={32} />
            <h1 className="text-3xl font-bold">Termékadatbázis</h1>
          </div>
          <p className="text-lg">
            Kezeld a termékeket, árakat és vonalkódokat. Későbbi mobilalkalmazás integráció támogatásával.
          </p>
        </div>

        {/* Költés-összefoglaló: mire megy el a legtöbb, mire figyelj */}
        <div className="mb-6">
          {koltesBetoltes && koltesSorok.length === 0 ? (
            <div className="rounded-3xl border border-slate-200 bg-white p-5 text-sm text-slate-500">
              Költés-adatok betöltése…
            </div>
          ) : (
            <KoltesOsszefoglalo
              osszesites={koltesOsszesites}
              idoszakCimke={idoszakAdat.cimke}
              osszevetheto={idoszakAdat.napok !== null}
              onTermekValaszt={(nev) => {
                setSearchTerm(nev)
                setFilterCategory('all')
                setFilterStore('all')
                setCsakVasarolt(false)
              }}
            />
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Bal oldali panel - JSON Import */}
          <div className="space-y-6">
            <Card className="bg-white shadow-lg border-0">
              <CardHeader className="p-4 sm:p-6">
                <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
                  <Upload size={18} className="text-blue-600 sm:w-5 sm:h-5" />
                  Tömeges import
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4 sm:p-6">
                <Dialog open={showJsonDialog} onOpenChange={setShowJsonDialog}>
                  <DialogTrigger asChild>
                    <Button variant="outline" className="w-full h-10 sm:h-11 text-sm sm:text-base">
                      <Upload size={16} className="mr-2" />
                      JSON importálás
                    </Button>
                  </DialogTrigger>
                  <DialogContent className="w-[95vw] max-w-2xl h-[90vh] sm:h-auto sm:max-h-[85vh] flex flex-col p-0 gap-0">
                    <DialogHeader className="flex-shrink-0 p-4 sm:p-6 pb-3 sm:pb-4">
                      <DialogTitle className="text-lg sm:text-xl">Termékek importálása JSON-ból</DialogTitle>
                      <DialogDescription className="text-xs sm:text-sm mt-2">
                        Illessz be egy JSON tömböt a termékekkel (blokkból másolt adatok).
                      </DialogDescription>
                    </DialogHeader>
                    <div className="flex-1 overflow-hidden flex flex-col px-4 sm:px-6 pb-4 sm:pb-6 space-y-3 sm:space-y-4">
                      {/* Példa formátum - összecsukható mobilon */}
                      <details className="bg-gray-50 rounded-lg border border-gray-200">
                        <summary className="px-3 py-2 text-xs sm:text-sm font-medium text-gray-700 cursor-pointer hover:bg-gray-100 rounded-lg">
                          📄 Példa formátum
                        </summary>
                        <div className="px-3 pb-3 pt-2">
                          <div className="bg-white p-2 sm:p-3 rounded border text-xs font-mono text-gray-700 max-h-32 overflow-y-auto">
                            <pre>{jsonExample}</pre>
                          </div>
                        </div>
                      </details>
                      
                      {/* JSON beviteli mező */}
                      <div className="flex-1 min-h-0 flex flex-col">
                        <label className="text-xs sm:text-sm font-medium text-gray-700 mb-2 px-1">
                          JSON adatok:
                        </label>
                        <Textarea
                          placeholder="Illeszd be a JSON adatokat ide (blokkból másolt termékek)..."
                          value={jsonInput}
                          onChange={(e) => setJsonInput(e.target.value)}
                          className="font-mono text-xs sm:text-sm h-full resize-none flex-1 min-h-[200px] sm:min-h-[250px]"
                        />
                        <p className="text-xs text-gray-500 mt-2 px-1">
                          💡 Tipp: Másold ki a blokkból az összes terméket, és illeszd be ide.
                        </p>
                      </div>
                      
                      {/* Gombok */}
                      <div className="flex flex-col sm:flex-row gap-2 pt-2">
                        <Button 
                          onClick={importFromJson} 
                          disabled={isLoading || !jsonInput.trim()} 
                          className="flex-1 h-11 sm:h-10 text-sm sm:text-base"
                        >
                          <Upload size={16} className="mr-2" />
                          {isLoading ? 'Importálás...' : 'Termékek importálása'}
                        </Button>
                        <Button 
                          variant="outline" 
                          onClick={() => setShowJsonDialog(false)}
                          className="h-11 sm:h-10 text-sm sm:text-base sm:w-24"
                        >
                          Mégse
                        </Button>
                      </div>
                    </div>
                  </DialogContent>
                </Dialog>
              </CardContent>
            </Card>
          </div>

          {/* Jobb oldali panel - Termékek listája */}
          <div className="lg:col-span-2">
            <Card className="bg-white shadow-lg border-0">
              <CardHeader>
                <CardTitle className="flex flex-wrap items-center gap-2">
                  <Package size={20} className="text-green-600" />
                  Termékek ({filteredProducts.length})
                  <Button
                    variant="outline"
                    size="sm"
                    className="ml-auto"
                    onClick={() => setDuplikatumNyitva(true)}
                    title="Azonos vagy nagyon hasonló nevű termékek keresése és összevonása"
                  >
                    <CopyCheck size={14} className="mr-1" />
                    Duplikátumok ({duplikatumDb})
                  </Button>
                </CardTitle>
                <CardDescription>
                  Kezeld a termékeidet, árait és vonalkódjait. Az eltérő néven bevitt, azonos termékeket
                  a <Merge size={12} className="inline -mt-0.5" /> gombbal vonhatod össze.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {/* Szűrők */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
                  <div className="relative">
                    <Search className="absolute left-3 top-3 h-4 w-4 text-gray-400" />
                    <Input
                      placeholder="Keresés név, márka, vonalkód szerint..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="pl-10"
                    />
                  </div>
                  <Select value={filterCategory} onValueChange={setFilterCategory}>
                    <SelectTrigger>
                      <SelectValue placeholder="Összes kategória" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Összes kategória</SelectItem>
                      {availableCategories.map((category) => (
                        <SelectItem key={category} value={category}>
                          {category}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select value={filterStore} onValueChange={setFilterStore}>
                    <SelectTrigger>
                      <SelectValue placeholder="Összes bolt" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Összes bolt</SelectItem>
                      {availableStores.map((store) => (
                        <SelectItem key={store} value={store}>
                          {store}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6 -mt-2 items-center">
                  <Select value={idoszak} onValueChange={setIdoszak}>
                    <SelectTrigger aria-label="Költés időszaka">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {IDOSZAKOK.map((i) => (
                        <SelectItem key={i.ertek} value={i.ertek}>
                          {i.cimke}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select value={rendezes} onValueChange={(v) => setRendezes(v as Rendezes)}>
                    <SelectTrigger aria-label="Rendezés">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="koltes">Legtöbb költés elöl</SelectItem>
                      <SelectItem value="gyakorisag">Leggyakoribb vásárlás elöl</SelectItem>
                      <SelectItem value="novekedes">Legnagyobb növekedés elöl</SelectItem>
                      <SelectItem value="legujabb">Legújabb termék elöl</SelectItem>
                      <SelectItem value="nev">Név szerint</SelectItem>
                    </SelectContent>
                  </Select>
                  <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                    <Checkbox
                      checked={csakVasarolt}
                      onCheckedChange={(v) => setCsakVasarolt(v === true)}
                    />
                    Csak az időszakban vásárolt termékek
                  </label>
                </div>

                {/* Termékek táblázat */}
                {filteredProducts.length === 0 ? (
                  <div className="text-center py-8 text-gray-500">
                    <Package size={48} className="mx-auto mb-4 text-gray-300" />
                    <p>Még nincsenek termékek az adatbázisban</p>
                    <p className="text-sm">Importálj termékeket a JSON import funkcióval!</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Termék</TableHead>
                          <TableHead>Kategória</TableHead>
                          <TableHead>Bolt</TableHead>
                          <TableHead>Ár</TableHead>
                          <TableHead className="text-right">Költés</TableHead>
                          <TableHead className="text-right">Vásárlás</TableHead>
                          <TableHead className="text-right">Változás</TableHead>
                          <TableHead>Műveletek</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredProducts.map((product) => (
                          <TableRow key={product.id}>
                            <TableCell>
                              <div>
                                <div className="font-medium">{product.name}</div>
                                {product.brand && (
                                  <div className="text-sm text-gray-500">{product.brand}</div>
                                )}
                                {product.barcode && (
                                  <div className="flex items-center gap-1 text-xs text-gray-400">
                                    <QrCode size={12} />
                                    <span className="font-mono">{product.barcode}</span>
                                  </div>
                                )}
                              </div>
                            </TableCell>
                            <TableCell>
                              <Badge variant="outline">{product.category}</Badge>
                            </TableCell>
                            <TableCell>
                              {product.store_name ? (
                                <div className="flex items-center gap-1">
                                  <Store size={14} className="text-gray-400" />
                                  <span className="text-sm">{product.store_name}</span>
                                </div>
                              ) : (
                                <span className="text-gray-400">-</span>
                              )}
                            </TableCell>
                            <TableCell>
                              {product.price ? (
                                <div className="flex items-center gap-1">
                                  <Coins size={14} className="text-green-600" />
                                  <span className="font-medium">{formatCurrency(product.price)}</span>
                                  <span className="text-xs text-gray-500">/{product.unit}</span>
                                </div>
                              ) : (
                                <span className="text-gray-400">-</span>
                              )}
                            </TableCell>
                            <KoltesCellak koltes={termekKoltese(product)} osszevetheto={idoszakAdat.napok !== null} />
                            <TableCell>
                              <div className="flex gap-1">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setEditingProduct(product)}
                                  title="Szerkesztés"
                                >
                                  <Edit size={14} />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setOsszevonasCel(product)}
                                  title="Összevonás: más (pl. eltérő néven bevitt) termékek beolvasztása ebbe"
                                  className="text-teal-700 hover:text-teal-800"
                                >
                                  <Merge size={14} />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => deleteProduct(product.id)}
                                  className="text-red-600 hover:text-red-700"
                                >
                                  <Trash2 size={14} />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>

        {/* Összevonás dialog */}
        <TermekOsszevonasDialog
          cel={osszevonasCel}
          osszesTermek={products}
          onClose={() => setOsszevonasCel(null)}
          onKesz={loadProducts}
        />

        {/* Duplikátum-kereső */}
        <DuplikatumKeresoDialog
          open={duplikatumNyitva}
          onClose={() => {
            setDuplikatumNyitva(false)
            loadKoltes()
          }}
          userId={currentUser?.id ?? null}
          termekek={products}
          nemDuplikatum={nemDuplikatum}
          setNemDuplikatum={setNemDuplikatum}
          onValtozas={loadProducts}
        />

        {/* Szerkesztési dialog */}
        {editingProduct && (
          <Dialog open={!!editingProduct} onOpenChange={() => setEditingProduct(null)}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Termék szerkesztése</DialogTitle>
              </DialogHeader>
              <div className="space-y-4">
                <Input
                  placeholder="Termék neve"
                  value={editingProduct.name}
                  onChange={(e) => setEditingProduct({...editingProduct, name: e.target.value})}
                />
                <Input
                  placeholder="Márka"
                  value={editingProduct.brand || ''}
                  onChange={(e) => setEditingProduct({...editingProduct, brand: e.target.value})}
                />
                <Select value={editingProduct.category} onValueChange={(value) => setEditingProduct({...editingProduct, category: value})}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.map((category) => (
                      <SelectItem key={category} value={category}>
                        {category}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={editingProduct.store_name || ''} onValueChange={(value) => setEditingProduct({...editingProduct, store_name: value})}>
                  <SelectTrigger>
                    <SelectValue placeholder="Bolt" />
                  </SelectTrigger>
                  <SelectContent>
                    {STORES.map((store) => (
                      <SelectItem key={store} value={store}>
                        {store}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    type="number"
                    placeholder="Ár"
                    value={editingProduct.price || ''}
                    onChange={(e) => setEditingProduct({...editingProduct, price: parseInt(e.target.value) || undefined})}
                  />
                  <Select value={editingProduct.unit} onValueChange={(value) => setEditingProduct({...editingProduct, unit: value})}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {UNITS.map((unit) => (
                        <SelectItem key={unit} value={unit}>
                          {unit}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Input
                  placeholder="Vonalkód"
                  value={editingProduct.barcode || ''}
                  onChange={(e) => setEditingProduct({...editingProduct, barcode: e.target.value})}
                />
                <div className="flex gap-2">
                  <Button onClick={() => updateProduct(editingProduct)} disabled={isLoading} className="flex-1">
                    {isLoading ? 'Mentés...' : 'Mentés'}
                  </Button>
                  <Button variant="outline" onClick={() => setEditingProduct(null)}>
                    Mégse
                  </Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        )}
      </div>
    </div>
  )
}

const forintRovid = (osszeg: number) =>
  `${osszeg.toLocaleString('hu-HU', { maximumFractionDigits: 0 })} Ft`

/** A termék-sor költés-, vásárlás- és változás-cellái az aktuális időszakra. */
function KoltesCellak({ koltes, osszevetheto }: { koltes?: TermekKoltes; osszevetheto: boolean }) {
  const ures = <span className="text-gray-400">-</span>
  const valtozas = koltes?.valtozasSzazalek ?? null
  return (
    <>
      <TableCell className="text-right">
        {koltes && koltes.osszKoltes > 0 ? (
          <div className="ml-auto w-28">
            <div className="font-medium tabular-nums">{forintRovid(koltes.osszKoltes)}</div>
            <div className="mt-1 flex items-center gap-1.5">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-100">
                <div
                  className="h-full rounded-full bg-teal-600"
                  style={{ width: `${Math.min(100, Math.max(2, koltes.reszesedes))}%` }}
                />
              </div>
              <span className="text-xs tabular-nums text-gray-500">
                {koltes.reszesedes.toLocaleString('hu-HU', { maximumFractionDigits: 1 })}%
              </span>
            </div>
          </div>
        ) : ures}
      </TableCell>
      <TableCell className="text-right">
        {koltes && koltes.vasarlasDb > 0 ? (
          <div className="tabular-nums">
            <div>{koltes.vasarlasDb}×</div>
            <div className="text-xs text-gray-500">
              {koltes.vasarlasHavonta.toLocaleString('hu-HU', { maximumFractionDigits: 1 })}×/hó
            </div>
          </div>
        ) : ures}
      </TableCell>
      <TableCell className="text-right tabular-nums">
        {!osszevetheto || valtozas === null ? ures : (
          <span className={valtozas > 0 ? 'text-rose-700 font-medium' : valtozas < 0 ? 'text-emerald-700' : 'text-gray-600'}>
            {valtozas > 0 ? '↑' : valtozas < 0 ? '↓' : ''} {Math.abs(Math.round(valtozas))}%
          </span>
        )}
      </TableCell>
    </>
  )
}
