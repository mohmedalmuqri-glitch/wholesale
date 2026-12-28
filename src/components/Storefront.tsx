import { Fragment, useMemo, useState, useEffect, useCallback } from 'react';
import {
  Bell,
  Bot,
  CircleHelp,
  Percent,
  Search,
  ShoppingCart,
  Package,
  Check,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import type { AppBanner, BottomTab, CartItem, Category, CartUnit, ComponentId, Customer, DesignSettings, HomeSectionId, OfferCategory, Product } from '@/types';
import { STORAGE_KEYS } from '@/types';
import { formatSAR } from '@/utils';
import { CartDrawer } from './CartDrawer';
import { OrdersTab } from './OrdersTab';
import { ProfileTab } from './ProfileTab';
import { useLocalStorage } from '@/hooks/useLocalStorage';
import { useToast } from './Toast';
import { BottomNav } from './BottomNav';
import { ProductCard } from './ProductCard';
import { fetchSettings } from '@/lib/db';
import { CategoryRail } from './CategoryRail';
import { supabase } from '@/lib/supabase';
import { useBanners } from '@/hooks/useBanners';
import { OfferSection } from './OfferSection';
import { NotificationsPanel } from './NotificationsPanel';
import { AIAssistant } from './AIAssistant';
import { useFcm } from '@/hooks/useFcm';
import { fetchNotifications, fetchReadNotificationIds } from '@/lib/db';

type StorefrontProps = {
  categories: Category[];
  products: Product[];
  offerCategories: OfferCategory[];
  design: DesignSettings;
  dataLoading?: boolean;
  dataError?: string | null;
  onRetry?: () => void;
};

export function Storefront({ categories, products, offerCategories, design, dataLoading = false, dataError = null, onRetry }: StorefrontProps) {
  const [query, setQuery] = useState('');
  const [activeCat, setActiveCat] = useState<string>('all');
  const [activeTab, setActiveTab] = useState<BottomTab>('home');
  const [cartOpen, setCartOpen] = useState(false);
  const [cart, setCart] = useLocalStorage<CartItem[]>(STORAGE_KEYS.cart, []);
  const [customerId, setCustomerId] = useLocalStorage<string | null>(STORAGE_KEYS.customerId, null);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [choiceProduct, setChoiceProduct] = useState<Product | null>(null);
  const [choiceUnit, setChoiceUnit] = useState<CartUnit>('full');
  const [orderRefreshKey, setOrderRefreshKey] = useState(0);
  const [hideOffers, setHideOffers] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const { notify } = useToast();
  const { banners } = useBanners();
  const hidden = new Set<ComponentId>(design.hidden_components);

  // Load customer data when customerId is available
  const refreshCustomer = useCallback(async () => {
    if (!customerId) {
      setCustomer(null);
      return;
    }
    const { data, error } = await supabase
      .from('customers')
      .select('*')
      .eq('id', customerId)
      .maybeSingle();
    if (error) return;
    setCustomer(data as Customer | null);
  }, [customerId]);

  useEffect(() => {
    refreshCustomer();
  }, [refreshCustomer]);

  useEffect(() => {
    fetchSettings()
      .then((s) => setHideOffers(s.hide_offers_button))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (hideOffers && activeTab === 'offers') setActiveTab('store');
  }, [hideOffers, activeTab]);

  // FCM push notification setup
  useFcm(customerId);

  // Fetch unread notification count
  const refreshUnread = useCallback(async () => {
    try {
      const notifs = await fetchNotifications();
      const readSet = customerId ? await fetchReadNotificationIds(customerId) : new Set<string>();
      setUnreadCount(notifs.filter((n) => !readSet.has(n.id)).length);
    } catch {
      // silent
    }
  }, [customerId]);

  useEffect(() => {
    refreshUnread();
    const channel = supabase
      .channel('customer-notifs-rt')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications' }, refreshUnread)
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [refreshUnread]);

  const handleNotifUnreadChange = (count: number) => setUnreadCount(count);

  // Realtime subscription for customer's orders
  useEffect(() => {
    if (!customerId) return;
    const channel = supabase
      .channel('customer-orders-rt')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders', filter: `customer_id=eq.${customerId}` },
        () => setOrderRefreshKey((k) => k + 1)
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [customerId]);

  const filtered = useMemo(() => {
    return products.filter((p) => {
      const matchesCat = activeCat === 'all' || p.category_id === activeCat;
      const matchesQuery =
        !query.trim() || p.name.toLowerCase().includes(query.trim().toLowerCase());
      return matchesCat && matchesQuery;
    });
  }, [products, activeCat, query]);

  const cartCount = cart.reduce((sum, i) => sum + i.qty, 0);
  const fullQtyOf = (productId: string) =>
    cart.find((i) => i.productId === productId && i.unit === 'full')?.qty ?? 0;

  const addFullCarton = (productId: string) => {
    setCart((prev) => {
      const existing = prev.find((i) => i.productId === productId && i.unit === 'full');
      if (existing) {
        return prev.map((i) =>
          i.productId === productId && i.unit === 'full' ? { ...i, qty: i.qty + 1 } : i
        );
      }
      return [...prev, { productId, unit: 'full' as const, qty: 1 }];
    });
    notify('تمت إضافة الكرتون الكامل إلى السلة');
  };

  const addWithChoice = (productId: string, unit: CartUnit) => {
    setCart((prev) => {
      const existing = prev.find((i) => i.productId === productId && i.unit === unit);
      if (existing) {
        return prev.map((i) =>
          i.productId === productId && i.unit === unit ? { ...i, qty: i.qty + 1 } : i
        );
      }
      return [...prev, { productId, unit, qty: 1 }];
    });
    notify(unit === 'half' ? 'تمت إضافة نصف الكرتون إلى السلة' : 'تمت إضافة الكرتون الكامل إلى السلة');
  };

  const handleAddClick = (product: Product) => {
    if (product.half_carton_enabled) {
      setChoiceUnit('full');
      setChoiceProduct(product);
    } else {
      addFullCarton(product.id);
    }
  };

  const confirmChoice = () => {
    if (!choiceProduct) return;
    addWithChoice(choiceProduct.id, choiceUnit);
    setChoiceProduct(null);
  };

  const inc = (productId: string, unit: CartUnit) =>
    setCart((prev) =>
      prev.map((i) =>
        i.productId === productId && i.unit === unit ? { ...i, qty: i.qty + 1 } : i
      )
    );
  const dec = (productId: string, unit: CartUnit) =>
    setCart((prev) =>
      prev
        .map((i) =>
          i.productId === productId && i.unit === unit ? { ...i, qty: i.qty - 1 } : i
        )
        .filter((i) => i.qty > 0)
    );
  const remove = (productId: string, unit: CartUnit) =>
    setCart((prev) => prev.filter((i) => !(i.productId === productId && i.unit === unit)));
  const clear = () => setCart([]);

  const addToCartBatch = (productId: string, unit: CartUnit, qty: number) => {
    setCart((prev) => {
      const existing = prev.find((i) => i.productId === productId && i.unit === unit);
      if (existing) {
        return prev.map((i) =>
          i.productId === productId && i.unit === unit ? { ...i, qty: i.qty + qty } : i
        );
      }
      return [...prev, { productId, unit, qty }];
    });
  };

  const handleCustomerSaved = (c: Customer) => {
    setCustomerId(c.id);
    setCustomer(c);
    setOrderRefreshKey((k) => k + 1);
  };

  return (
    <div className="min-h-screen bg-sand-50">
      <header className="sticky top-0 z-30 border-b border-sand-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="flex items-center gap-2 text-right transition-transform active:scale-95 shrink-0"
            aria-label="الرئيسية"
          >
            <img src="/Screenshot_٢٠٢٦٠٩٢٠-٠٠٠٨٠٢_Gallery.jpg" alt="شعار شعوب" className="h-11 w-11 rounded-xl object-cover" />
            <span className="leading-none">
              <strong className="block font-display text-lg font-extrabold tracking-tight text-sand-900">شعوب</strong>
              <span className="mt-1 block text-[9px] font-bold uppercase tracking-[0.22em] text-orange-500">SHOU'UB</span>
            </span>
          </button>

          {activeTab === 'store' && !hidden.has('category_rail') && (
            <div className="flex-1 min-w-0">
              <CategoryRail categories={categories} activeCat={activeCat} onSelect={setActiveCat} />
            </div>
          )}

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setAssistantOpen(true)}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-brand-600 to-brand-700 text-white shadow-soft transition hover:brightness-110 active:scale-95"
              aria-label="المساعد الذكي"
            >
              <Bot size={18} />
            </button>
            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              className="relative flex h-10 w-10 items-center justify-center rounded-full border border-sand-200 bg-white text-sand-600 transition hover:border-brand-300 hover:text-brand-700"
              aria-label="الإشعارات"
            >
              <Bell size={18} />
              {unreadCount > 0 && (
                <span className="absolute -left-1 -top-1 flex h-5 min-w-[20px] items-center justify-center rounded-full border-2 border-white bg-theme-badge px-1 text-[10px] font-bold text-white animate-pop-in">
                  {unreadCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => notify('يسعدنا مساعدتك، تواصل معنا عبر صفحة الدعم')}
              className="hidden h-10 items-center gap-2 rounded-full border border-sand-200 bg-white px-3 text-xs font-bold text-sand-600 transition hover:border-brand-300 hover:text-brand-700 sm:flex"
            >
              <CircleHelp size={17} />
              الدعم
            </button>
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="relative flex h-10 w-10 items-center justify-center rounded-full bg-brand-700 text-white shadow-soft transition hover:bg-brand-800 active:scale-95"
              aria-label="السلة"
            >
              <ShoppingCart size={18} />
              {cartCount > 0 && (
                <span className="absolute -left-1 -top-1 flex h-5 min-w-[20px] items-center justify-center rounded-full border-2 border-white bg-theme-badge px-1 text-[10px] font-bold text-white animate-pop-in">
                  {cartCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {activeTab === 'store' && !hidden.has('search_bar') && (
        <div className="mx-auto max-w-5xl px-4 pt-4 sm:px-6">
          <div className="relative mb-2">
            <Search size={18} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sand-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث عن منتج..."
              className="h-11 w-full rounded-full border border-transparent bg-sand-100 pl-4 pr-10 text-sm text-sand-800 outline-none transition-all placeholder:text-sand-400 focus:border-brand-400 focus:bg-white"
            />
          </div>
        </div>
      )}

      {/* Tab content */}
      {activeTab === 'home' ? (
        <HomeTab
          productsCount={products.length}
          banners={banners.home}
          design={design}
          onShop={() => setActiveTab('store')}
          onOffers={() => setActiveTab('offers')}
          onSupport={() => notify('يسعدنا مساعدتك، تواصل معنا عبر صفحة الدعم')}
        />
      ) : activeTab === 'offers' ? (
        <OffersTab
          banners={banners.offers}
          offerCategories={offerCategories}
          offerProducts={products.filter((product) => product.is_offer)}
          onAdd={addFullCarton}
          onShop={() => setActiveTab('store')}
        />
      ) : activeTab === 'store' ? (
        <main className="max-w-5xl mx-auto px-4 sm:px-6 py-4 pb-32">
          {dataError && products.length > 0 && <StaleDataBanner onRetry={onRetry} />}
          {products.length === 0 && dataLoading ? (
            <ProductsSkeleton />
          ) : products.length === 0 && dataError ? (
            <DataErrorState message={dataError} onRetry={onRetry} />
          ) : filtered.length === 0 ? (
            <EmptyState query={query} hasProducts={products.length > 0} />
          ) : (
            <div className={design.product_layout === 'list' ? 'flex flex-col gap-3' : 'grid grid-cols-2 gap-3 sm:gap-4'}>
              {filtered.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  layout={design.product_layout}
                  showBadge={!hidden.has('product_badge')}
                  showUnitLabel={!hidden.has('product_unit_label')}
                  showQtyControls={!hidden.has('product_qty_controls')}
                  fullQty={fullQtyOf(product.id)}
                  onAddClick={() => handleAddClick(product)}
                  onInc={() => inc(product.id, 'full')}
                  onDec={() => dec(product.id, 'full')}
                />
              ))}
            </div>
          )}
        </main>
      ) : activeTab === 'orders' ? (
        <OrdersTab customerId={customerId} refreshKey={orderRefreshKey} />
      ) : (
        <ProfileTab customer={customer} onSaved={handleCustomerSaved} />
      )}

      <BottomNav activeTab={activeTab} onChange={setActiveTab} order={design.nav_order} hideOffers={hideOffers} />

      <CartDrawer
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        items={cart}
        products={products}
        customerId={customerId}
        customerName={customer?.business_name ?? customer?.user_name ?? ''}
        customerPhone={customer?.phone ?? ''}
        customerArea={customer?.business_name ?? ''}
        onInc={inc}
        onDec={dec}
        onRemove={remove}
        onClear={clear}
        onViewOrders={() => setActiveTab('orders')}
      />

      {/* Half-carton choice modal */}
      {choiceProduct && (
        <ChoiceModal
          product={choiceProduct}
          unit={choiceUnit}
          onUnitChange={setChoiceUnit}
          onConfirm={confirmChoice}
          onClose={() => setChoiceProduct(null)}
        />
      )}

      <AIAssistant
        open={assistantOpen}
        onClose={() => setAssistantOpen(false)}
        products={products}
        cart={cart}
        onAddToCart={addToCartBatch}
      />

      <NotificationsPanel
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        customerId={customerId}
        onUnreadChange={handleNotifUnreadChange}
      />
    </div>
  );
}

function HomeTab({
  productsCount,
  banners,
  design,
  onShop,
  onOffers,
  onSupport,
}: {
  productsCount: number;
  banners: AppBanner[];
  design: DesignSettings;
  onShop: () => void;
  onOffers: () => void;
  onSupport: () => void;
}) {
  const hidden = new Set<ComponentId>(design.hidden_components);
  const visibleSections = design.home_section_order.filter((id) => !hidden.has(id));

  const renderSection = (id: HomeSectionId) => {
    switch (id) {
      case 'banner':
        return banners.length > 0 ? (
          <div className="col-span-full">
            <BannerDisplay banners={banners} onShop={onShop} />
          </div>
        ) : (
          <HeroFallback className="col-span-full" onShop={onShop} />
        );
      case 'stats':
        return (
          <div className="rounded-2xl border border-sand-200 bg-white p-4 shadow-card">
            <p className="text-2xl font-extrabold text-brand-700">{productsCount}</p>
            <p className="mt-1 text-xs font-bold text-sand-500">منتج متاح</p>
          </div>
        );
      case 'offers_card':
        return (
          <button
            type="button"
            onClick={onOffers}
            className="rounded-2xl border border-sand-200 bg-white p-4 text-right shadow-card transition hover:border-orange-300"
          >
            <Percent className="text-orange-500" size={22} />
            <p className="mt-2 text-xs font-bold text-sand-700">العروض الحصرية</p>
          </button>
        );
      case 'support_card':
        return (
          <button
            type="button"
            onClick={onSupport}
            className="col-span-2 rounded-2xl border border-sand-200 bg-white p-4 text-right shadow-card transition hover:border-orange-300 sm:col-span-1"
          >
            <CircleHelp className="text-orange-500" size={22} />
            <p className="mt-2 text-xs font-bold text-sand-700">تحتاج مساعدة؟</p>
          </button>
        );
    }
  };

  return (
    <main className="mx-auto max-w-5xl px-4 pb-32 sm:px-6">
      <section className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {visibleSections.map((id) => (
          <Fragment key={id}>{renderSection(id)}</Fragment>
        ))}
      </section>
    </main>
  );
}

function HeroFallback({ className = '', onShop }: { className?: string; onShop: () => void }) {
  return (
    <section className={`relative mt-4 min-h-[250px] overflow-hidden rounded-[28px] bg-[#0f3155] shadow-soft ${className}`}>
      <img
        src="/Screenshot_٢٠٢٦٠٩٢٠-٠٠٠٨٠٢_Gallery.jpg"
        alt=""
        aria-hidden="true"
        className="absolute inset-0 h-full w-full object-cover opacity-[0.12] mix-blend-screen"
      />
      <div className="absolute -left-16 -top-16 h-48 w-48 rounded-full bg-orange-500/20 blur-3xl" />
      <div className="relative flex min-h-[250px] flex-col justify-center p-6 text-white sm:p-10">
        <span className="mb-4 inline-flex w-fit rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-bold text-orange-200">
          منصة شعوب للتجارة
        </span>
        <h1 className="max-w-md font-display text-3xl font-extrabold leading-tight sm:text-4xl">
          كل احتياجاتك بالجملة، في مكان واحد
        </h1>
        <p className="mt-3 max-w-sm text-sm leading-7 text-white/75">
          اكتشف المنتجات، اطلب بسهولة، وتابع طلباتك من البداية حتى التوصيل.
        </p>
        <button
          type="button"
          onClick={onShop}
          className="mt-6 flex h-11 w-fit items-center rounded-full bg-theme-button px-6 text-sm font-extrabold text-white shadow-lg transition hover:brightness-110 active:scale-95"
        >
          ابدأ التسوق
        </button>
      </div>
    </section>
  );
}


/* ---------------- Offers tab ---------------- */

function OffersTab({
  banners,
  offerCategories,
  offerProducts,
  onAdd,
  onShop,
}: {
  banners: AppBanner[];
  offerCategories: OfferCategory[];
  offerProducts: Product[];
  onAdd: (productId: string) => void;
  onShop: () => void;
}) {
  return (
    <main className="mx-auto max-w-5xl px-4 pb-32 sm:px-6">
      <BannerDisplay banners={banners} onShop={onShop} rounded={false} minHeight={220} />

      <div className="mt-6" dir="rtl">
        <h2 className="mb-4 text-lg font-extrabold text-sand-900">عروض شعوب</h2>
        {offerCategories.length === 0 || offerProducts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-sand-300 bg-white py-16 text-center shadow-card">
            <Percent size={48} strokeWidth={1.2} className="mx-auto mb-3 text-orange-400" />
            <p className="font-bold text-sand-600">لا توجد عروض مضافة حالياً</p>
            <p className="mt-1 text-sm text-sand-400">سيتم عرض المنتجات المخفّضة هنا قريباً</p>
            <button type="button" onClick={onShop} className="mt-4 inline-flex h-10 items-center rounded-full bg-brand-600 px-5 text-sm font-bold text-white transition hover:bg-brand-700 active:scale-95">تصفح المتجر</button>
          </div>
        ) : (
          <div className="space-y-7">
            {offerCategories.map((category) => {
              const categoryProducts = offerProducts.filter((product) => product.offer_category_id === category.id);
              if (categoryProducts.length === 0) return null;
              return <OfferSection key={category.id} category={category} products={categoryProducts} onAdd={onAdd} />;
            })}
          </div>
        )}
      </div>
    </main>
  );
}

/* ---------------- Banner display ---------------- */

function BannerDisplay({
  banners,
  onShop,
  rounded = true,
  minHeight = 250,
}: {
  banners: AppBanner[];
  onShop?: () => void;
  rounded?: boolean;
  minHeight?: number;
}) {
  const [activeIndex, setActiveIndex] = useState(0);
  const safeIndex = banners.length > 0 ? Math.min(activeIndex, banners.length - 1) : 0;

  useEffect(() => {
    setActiveIndex(0);
  }, [banners.length]);

  useEffect(() => {
    if (banners.length < 2) return;
    const timer = window.setInterval(() => {
      setActiveIndex((current) => (current + 1) % banners.length);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [banners.length]);

  if (banners.length > 0) {
    return (
      <section
        className={`relative mt-4 overflow-hidden bg-sand-200 shadow-soft ${rounded ? 'rounded-[28px]' : ''}`}
        style={{ minHeight }}
        aria-roledescription="carousel"
        aria-label="بانرات التطبيق"
      >
        {banners.map((banner, index) => (
          <img
            key={banner.id}
            src={banner.image_url}
            alt={banner.alt_text || `بانر ${index + 1}`}
            className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ${index === safeIndex ? 'opacity-100' : 'opacity-0'}`}
            style={{ minHeight }}
          />
        ))}
        <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 bg-gradient-to-t from-black/35 to-transparent px-4 pb-4 pt-12">
          {onShop ? (
            <button
              type="button"
              onClick={onShop}
              className="flex h-10 items-center rounded-full bg-theme-button px-5 text-sm font-extrabold text-white shadow-lg transition hover:brightness-110 active:scale-95"
            >
              تسوّق الآن
            </button>
          ) : <span />}
          {banners.length > 1 && (
            <div className="flex items-center gap-1.5" role="tablist" aria-label="اختيار البانر">
              {banners.map((banner, index) => (
                <button
                  key={banner.id}
                  type="button"
                  onClick={() => setActiveIndex(index)}
                  className={`h-2 rounded-full transition-all ${index === safeIndex ? 'w-6 bg-white' : 'w-2 bg-white/60 hover:bg-white'}`}
                  aria-label={`عرض البانر ${index + 1}`}
                  aria-selected={index === safeIndex}
                  role="tab"
                />
              ))}
            </div>
          )}
        </div>
      </section>
    );
  }

  return (
    <section
      className={`relative mt-4 flex items-center justify-center overflow-hidden bg-gradient-to-br from-brand-700 to-brand-900 shadow-soft ${rounded ? 'rounded-[28px]' : ''}`}
      style={{ minHeight }}
    >
      <div className="absolute -left-16 -top-16 h-48 w-48 rounded-full bg-orange-500/20 blur-3xl" />
      <div className="relative p-6 text-center text-white">
        <Percent size={40} className="mx-auto mb-3 text-orange-300" />
        <h2 className="font-display text-xl font-extrabold sm:text-2xl">بانر العروض</h2>
        <p className="mt-2 text-xs text-white/70">سيظهر بانر العروض هنا بعد رفع الصورة من لوحة التحكم</p>
      </div>
    </section>
  );
}

/* ---------------- Choice modal ---------------- */

function ChoiceModal({
  product,
  unit,
  onUnitChange,
  onConfirm,
  onClose,
}: {
  product: Product;
  unit: CartUnit;
  onUnitChange: (u: CartUnit) => void;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const fullPrice = product.price;
  const halfPrice = product.half_carton_price ?? 0;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm animate-fade-in" onClick={onClose} />
      <div className="relative bg-white w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl shadow-2xl animate-pop-in overflow-hidden">
        <div className="px-5 pt-5 pb-2">
          <h2 className="font-extrabold text-base text-sand-900 mb-1">اختر طريقة الشراء</h2>
          <p className="text-xs text-sand-500 line-clamp-1">{product.name}</p>
        </div>

        <div className="px-5 py-3 space-y-2.5">
          <ChoiceOption
            active={unit === 'full'}
            onClick={() => onUnitChange('full')}
            label="كرتون كامل"
            sub={product.full_carton_units ? `${product.full_carton_units} حبة` : undefined}
            price={fullPrice}
          />
          <ChoiceOption
            active={unit === 'half'}
            onClick={() => onUnitChange('half')}
            label="نصف كرتون"
            sub={product.half_carton_units ? `${product.half_carton_units} حبة` : undefined}
            price={halfPrice}
          />
        </div>

        <div className="px-5 pb-5 pt-2 flex gap-2">
          <button
            onClick={onClose}
            className="flex-1 h-11 rounded-full border border-sand-300 text-sand-700 font-bold text-sm hover:bg-sand-100 transition-colors"
          >
            إلغاء
          </button>
          <button
            onClick={onConfirm}
            className="flex-[2] h-11 rounded-full bg-theme-button hover:brightness-110 text-white font-bold text-sm transition-all shadow-soft"
          >
            تأكيد الإضافة للسلة
          </button>
        </div>
      </div>
    </div>
  );
}

function ChoiceOption({
  active,
  onClick,
  label,
  sub,
  price,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  sub?: string;
  price: number;
}) {
  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center gap-3 rounded-2xl border-2 p-3 transition-all text-right ${
        active ? 'border-blue-500 bg-blue-50' : 'border-sand-200 hover:border-sand-300 bg-white'
      }`}
    >
      <div
        className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
          active ? 'border-blue-500' : 'border-sand-300'
        }`}
      >
        {active && <Check size={12} className="text-blue-500" />}
      </div>
      <div className="flex-1 min-w-0">
        <p className="font-bold text-sm text-sand-800">{label}</p>
        {sub && <p className="text-xs text-sand-400 mt-0.5">{sub}</p>}
      </div>
      <span className="text-sm font-extrabold text-red-600 shrink-0">{formatSAR(price)}</span>
    </button>
  );
}

function EmptyState({ query, hasProducts }: { query: string; hasProducts: boolean }) {
  return (
    <div className="flex flex-col items-center justify-center py-20 text-center text-sand-400">
      <Package size={64} strokeWidth={1} className="mb-3" />
      {query ? (
        <p className="text-base font-medium">لا توجد نتائج لـ "{query}"</p>
      ) : hasProducts ? (
        <p className="text-base font-medium">لا توجد منتجات في هذا القسم</p>
      ) : (
        <p className="text-base font-medium">لا توجد منتجات بعد</p>
      )}
    </div>
  );
}

/* ---------------- Loading skeleton & error state ---------------- */

function ProductsSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4" aria-busy="true" aria-label="جارٍ التحميل">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="bg-white rounded-2xl border border-sand-200 overflow-hidden shadow-card">
          <div className="aspect-square bg-sand-100 animate-pulse" />
          <div className="p-3 space-y-2">
            <div className="h-4 w-3/4 rounded bg-sand-100 animate-pulse" />
            <div className="h-4 w-1/2 rounded bg-sand-100 animate-pulse" />
          </div>
        </div>
      ))}
    </div>
  );
}

function DataErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
      <span className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 text-red-500">
        <AlertTriangle size={28} />
      </span>
      <p className="text-base font-bold text-sand-800">تعذر تحميل المنتجات</p>
      <p className="mt-1 text-sm text-sand-500">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 flex h-11 items-center gap-2 rounded-full bg-brand-600 px-6 text-sm font-bold text-white transition hover:bg-brand-700 active:scale-95"
        >
          <Loader2 size={16} />
          إعادة المحاولة
        </button>
      )}
    </div>
  );
}

function StaleDataBanner({ onRetry }: { onRetry?: () => void }) {
  const [lastSync, setLastSync] = useState<string | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem('tajeri_data_cache_v3');
      if (raw) {
        const parsed = JSON.parse(raw) as { timestamp?: number };
        if (parsed.timestamp) {
          setLastSync(new Date(parsed.timestamp).toLocaleString('ar', { dateStyle: 'short', timeStyle: 'short' }));
        }
      }
    } catch {
      // ignore
    }
  }, []);

  return (
    <div className="mb-4 flex flex-col gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-2 text-sm text-amber-800">
        <AlertTriangle size={18} className="shrink-0" />
        <span>
          تُعرض بيانات محفوظة سابقاً
          {lastSync && <span className="text-amber-600"> (آخر تحديث: {lastSync})</span>}
        </span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full bg-amber-500 px-4 text-xs font-bold text-white transition hover:bg-amber-600"
        >
          <Loader2 size={14} />
          تحديث الآن
        </button>
      )}
    </div>
  );
}
