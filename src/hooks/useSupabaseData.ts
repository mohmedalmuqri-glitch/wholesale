import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { mapCategory, mapOfferCategory, mapProduct } from '@/lib/mappers';
import type { Category, OfferCategory, Product } from '@/types';

const CACHE_KEY = 'tajeri_data_cache_v3';
const FETCH_TIMEOUT_MS = 15000;
const REALTIME_RETRY_MS = 10000;
const REALTIME_MAX_RETRIES = 5;

function withTimeout<T>(promise: PromiseLike<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), FETCH_TIMEOUT_MS);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

type CachedData = {
  categories: Category[];
  offerCategories: OfferCategory[];
  products: Product[];
  timestamp: number;
};

type DataState = {
  categories: Category[];
  offerCategories: OfferCategory[];
  products: Product[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
};

function readCache(): CachedData | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as CachedData;
  } catch {
    return null;
  }
}

function writeCache(categories: Category[], offerCategories: OfferCategory[], products: Product[]): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ categories, offerCategories, products, timestamp: Date.now() }));
  } catch {
    // Cache is optional.
  }
}

/** Builds a clear Arabic error message from any fetch failure shape. */
function describeError(err: unknown): string {
  if (err instanceof Error && err.message === 'timeout') {
    return 'الاتصال بالخادم تجاوز 15 ثانية (مهلة زمنية)';
  }

  const e = err as { message?: string; code?: string; details?: string; hint?: string } | null;
  if (!e) return 'خطأ غير معروف';

  const rawMessage = e.message ?? '';
  const parts: string[] = [];

  // Network-level failures surface as TypeError "Failed to fetch" in browsers.
  if (rawMessage === 'Failed to fetch' || rawMessage === 'NetworkError when attempting to fetch resource.') {
    return 'انقطاع في الشبكة: تعذر الوصول إلى الخادم، تحقق من اتصالك بالإنترنت';
  }

  if (e.code) parts.push(`كود الخطأ: ${e.code}`);
  if (rawMessage) parts.push(rawMessage);
  if (e.details) parts.push(e.details);
  if (e.hint) parts.push(e.hint);

  return parts.length > 0 ? parts.join(' - ') : 'تعذر تحميل البيانات';
}

export function useSupabaseData(): DataState {
  const [categories, setCategories] = useState<Category[]>([]);
  const [offerCategories, setOfferCategories] = useState<OfferCategory[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const didInit = useRef(false);
  const realtimeRetries = useRef(0);
  const realtimeRetryTimer = useRef<number | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [catRes, offerCatRes, prodRes] = await Promise.all([
        withTimeout(
          supabase
            .from('categories')
            .select('id,name,color,image,active_image,parent_id,sort_order,created_at')
            .order('created_at', { ascending: true })
        ),
        withTimeout(
          supabase
            .from('offer_categories')
            .select('id,name,created_at')
            .order('created_at', { ascending: true })
        ),
        withTimeout(
          supabase
            .from('products')
            .select('id,name,category_id,price,image,description,full_carton_units,half_carton_enabled,half_carton_price,half_carton_units,stock,is_offer,offer_category_id,discount_percentage,old_price,created_at')
            .order('created_at', { ascending: false })
        ),
      ]);

      if (catRes.error) throw catRes.error;
      if (offerCatRes.error) throw offerCatRes.error;
      if (prodRes.error) throw prodRes.error;

      const cats = (catRes.data ?? []).map((row) => mapCategory(row as Record<string, unknown>));
      const offerCats = (offerCatRes.data ?? []).map((row) => mapOfferCategory(row as Record<string, unknown>));
      const prods = (prodRes.data ?? []).map((row) => mapProduct(row as Record<string, unknown>));

      setCategories(cats);
      setOfferCategories(offerCats);
      setProducts(prods);
      writeCache(cats, offerCats, prods);
      setError(null);
    } catch (err) {
      // Keep showing cached data if we have it; the UI only surfaces the
      // error banner when there is nothing to display.
      setError(describeError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  const subscribeRealtime = useCallback(() => {
    if (realtimeRetryTimer.current) {
      clearTimeout(realtimeRetryTimer.current);
      realtimeRetryTimer.current = null;
    }

    const channel = supabase
      .channel('tajeri-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'categories' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'offer_categories' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, refresh)
      .subscribe((status) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          // Silent auto-retry with a cap so a dead socket never crashes the page.
          if (realtimeRetries.current < REALTIME_MAX_RETRIES) {
            realtimeRetries.current += 1;
            realtimeRetryTimer.current = window.setTimeout(() => {
              supabase.removeChannel(channel);
              subscribeRealtime();
            }, REALTIME_RETRY_MS * realtimeRetries.current);
          }
        } else if (status === 'SUBSCRIBED') {
          realtimeRetries.current = 0;
        }
      });
  }, [refresh]);

  useEffect(() => {
    const cached = readCache();
    if (cached) {
      setCategories(cached.categories);
      setOfferCategories(cached.offerCategories ?? []);
      setProducts(cached.products);
      setLoading(false);
    }

    if (didInit.current) return;
    didInit.current = true;
    refresh();
    subscribeRealtime();

    return () => {
      if (realtimeRetryTimer.current) {
        clearTimeout(realtimeRetryTimer.current);
        realtimeRetryTimer.current = null;
      }
    };
  }, [refresh, subscribeRealtime]);

  return { categories, offerCategories, products, loading, error, refresh };
}
