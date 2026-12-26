import { useHashRoute } from '@/hooks/useHashRoute';
import { ToastProvider } from '@/components/Toast';
import { Storefront } from '@/components/Storefront';
import { Admin } from '@/components/Admin';
import { AdminGate } from '@/components/AdminGate';
import { useSupabaseData } from '@/hooks/useSupabaseData';
import { useDesignSettings } from '@/hooks/useDesignSettings';

export default function App() {
  const route = useHashRoute();
  const design = useDesignSettings();
  const { categories, products, offerCategories, loading, error, refresh } = useSupabaseData();

  return (
    <ToastProvider>
      {route === 'admin' ? (
        <AdminGate>
          <Admin
            categories={categories}
            products={products}
            offerCategories={offerCategories}
            onRefresh={refresh}
          />
        </AdminGate>
      ) : (
        <Storefront
          categories={categories}
          products={products}
          offerCategories={offerCategories}
          design={design}
          dataLoading={loading}
          dataError={error}
          onRetry={refresh}
        />
      )}
    </ToastProvider>
  );
}
