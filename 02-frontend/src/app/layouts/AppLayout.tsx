/**
 * Ilovaning asosiy karkasi — sidebar + topbar + kontent.
 * Markup 1-bosqichdagi `frames/_partials.html` kanonik skeletidan olingan.
 */
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowDownUp, ArrowLeftRight, BarChart3, Bell, Building2, CircleHelp, FolderTree, LayoutGrid, LineChart,
  CreditCard, LogOut, Mail, Menu, Package, Phone, Printer, ScrollText, Search, Settings, ShoppingCart,
  Users, Wallet, Warehouse,
} from 'lucide-react';
import { cn } from '@/shared/lib/cn';
import { getList } from '@/shared/lib/api';
import { useDebouncedValue } from '@/shared/hooks';
import { useLowStockProducts } from '@/features/products/products.api';
import { STOCK_LEVEL_BADGE, STOCK_LEVEL_LABEL, USER_ROLE_LABEL } from '@/shared/types/domain';
import type { Customer, Order, Product, User } from '@/shared/types/domain';
import { useAuth } from '@/features/auth/auth.store';
import { ACCESS, hasAccess, type AccessRule } from '@/features/auth/access';
import { can } from '@/features/auth/permissions';
import { Avatar, Badge, Modal, toast } from '@/shared/ui';
import { SubscriptionBanner } from '@/features/subscription/SubscriptionBanner';
import { useSubscriptionRedirect } from '@/features/subscription/useSubscriptionRedirect';

interface NavEntry {
  to: string;
  label: string;
  icon: typeof LayoutGrid;
  /** Shown when the permissions satisfy the rule; without a rule — to everyone. */
  access?: AccessRule;
  end?: boolean;
}

interface NavGroup {
  label: string;
  items: NavEntry[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Asosiy',
    items: [
      { to: '/', label: 'Boshqaruv paneli', icon: LayoutGrid, end: true, access: ACCESS.dashboard },
      { to: '/orders', label: 'Sotuvlar', icon: ShoppingCart, access: ACCESS.orders },
      // POS-03
      { to: '/cash-shifts', label: 'Kassa smenasi', icon: Wallet, access: ACCESS.cashShifts },
      { to: '/customers', label: 'Mijozlar', icon: Users, access: ACCESS.customers },
    ],
  },
  {
    label: 'Ombor',
    items: [
      { to: '/products', label: 'Mahsulotlar', icon: Package, access: ACCESS.products },
      { to: '/warehouse', label: 'Ombor qoldiqlari', icon: Warehouse, end: true, access: ACCESS.stock },
      { to: '/warehouse/movements', label: 'Kirim / Chiqim', icon: ArrowDownUp, access: ACCESS.movements },
      // RET-06
      { to: '/warehouse/transfers', label: "Filiallararo ko'chirish", icon: ArrowLeftRight, access: ACCESS.transfers },
    ],
  },
  {
    label: 'Boshqaruv',
    items: [
      { to: '/reports', label: 'Hisobotlar', icon: LineChart, end: true, access: ACCESS.reports },
      { to: '/reports/abc', label: 'ABC tahlil', icon: BarChart3, access: ACCESS.abcReport },
      { to: '/categories', label: 'Kategoriyalar', icon: FolderTree, access: ACCESS.categories },
      { to: '/suppliers', label: 'Yetkazib beruvchilar', icon: Building2, access: ACCESS.suppliers },
      { to: '/users', label: 'Foydalanuvchilar', icon: Users, access: ACCESS.users },
      // ADR-13
      { to: '/cash-registers', label: 'Kassa apparatlari', icon: Printer, access: ACCESS.cashRegisters },
      { to: '/audit-logs', label: 'Audit jurnali', icon: ScrollText, access: ACCESS.auditLogs },
      { to: '/subscription', label: 'Obuna', icon: CreditCard, access: ACCESS.subscription },
      { to: '/profile', label: 'Profil va sozlamalar', icon: Settings },
    ],
  },
];

function visibleGroups(user: User | null): NavGroup[] {
  return NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => !item.access || hasAccess(user, item.access)),
  })).filter((group) => group.items.length > 0);
}

/** Topbar qidiruvi natijalari — haqiqiy `/products`, `/customers`, `/orders` so'rovlari. */
interface GlobalSearchResult {
  products: Product[];
  customers: Customer[];
  orders: Order[];
}

/** Which resources the user may search. */
type SearchScope = Record<keyof GlobalSearchResult, boolean>;

function useGlobalSearch(query: string, scope: SearchScope) {
  const trimmed = query.trim();
  return useQuery({
    queryKey: ['global-search', trimmed, scope],
    queryFn: async (): Promise<GlobalSearchResult> => {
      const params = { search: trimmed, limit: 5 };
      const [products, customers, orders] = await Promise.all([
        scope.products ? getList<Product>('/products', params) : null,
        scope.customers ? getList<Customer>('/customers', params) : null,
        scope.orders ? getList<Order>('/orders', params) : null,
      ]);
      return { products: products?.data ?? [], customers: customers?.data ?? [], orders: orders?.data ?? [] };
    },
    enabled: trimmed.length >= 2 && Object.values(scope).some(Boolean),
    staleTime: 15_000,
  });
}

/** Tashqariga bosilganda panelni yopadi (qidiruv/bildirishnoma dropdownlari uchun). */
function useClickOutside(onOutside: () => void): RefObject<HTMLDivElement | null> {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function handle(event: MouseEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) onOutside();
    }
    document.addEventListener('mousedown', handle);
    return () => document.removeEventListener('mousedown', handle);
  }, [onOutside]);
  return ref;
}

export function AppLayout() {
  const user = useAuth((s) => s.user);
  const logout = useAuth((s) => s.logout);
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  useSubscriptionRedirect();

  const [searchInput, setSearchInput] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const debouncedSearch = useDebouncedValue(searchInput, 300);
  const searchScope: SearchScope = {
    products: can(user, 'products.read'),
    customers: can(user, 'customers.read'),
    orders: can(user, 'orders.read'),
  };
  const canSearch = Object.values(searchScope).some(Boolean);
  const { data: searchResults, isFetching: searchLoading } = useGlobalSearch(debouncedSearch, searchScope);
  const searchRef = useClickOutside(() => setSearchOpen(false));

  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useClickOutside(() => setNotifOpen(false));
  const canSeeLowStock = searchScope.products;
  const { data: lowStockRes } = useLowStockProducts(5, canSeeLowStock);
  const lowStockItems = lowStockRes?.data ?? [];
  const lowStockTotal = lowStockRes?.meta.total ?? 0;

  const [helpOpen, setHelpOpen] = useState(false);

  const searchHasQuery = debouncedSearch.trim().length >= 2;
  const totalResults = searchResults
    ? searchResults.products.length + searchResults.customers.length + searchResults.orders.length
    : 0;

  // Mobil menyu marshrut almashganda yopiladi. Buni effekt bilan emas, havola
  // bosilgan joyda bajaramiz — effekt qo'shimcha render sikliga sabab bo'lardi.
  const closeMenu = () => setMenuOpen(false);

  async function handleLogout() {
    await logout();
    toast.info('Tizimdan chiqdingiz');
    navigate('/login', { replace: true });
  }

  function goTo(path: string) {
    setSearchOpen(false);
    setSearchInput('');
    navigate(path);
  }

  return (
    <div className="app-shell">
      <button
        type="button"
        className={cn('sidebar-backdrop', menuOpen && 'sidebar-backdrop--visible')}
        onClick={closeMenu}
        aria-label="Menyuni yopish"
        tabIndex={menuOpen ? 0 : -1}
      />

      <aside className={cn('sidebar', menuOpen && 'sidebar--open')}>
        <div className="sidebar__logo">
          <img
            className="sidebar__logo-mark"
            src="/binokor-mark.svg"
            alt=""
            width={28}
            height={28}
            aria-hidden
          />
          <span className="sidebar__logo-text">BINOKOR</span>
        </div>

        <nav className="sidebar__nav" aria-label="Asosiy navigatsiya">
          {visibleGroups(user).map((group) => (
            <div key={group.label} className="contents">
              <div className="nav-group-label">{group.label}</div>
              {group.items.map(({ to, label, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  className={({ isActive }) => cn('nav-item', isActive && 'nav-item--active')}
                  title={label}
                  onClick={closeMenu}
                >
                  <Icon size={20} aria-hidden />
                  <span>{label}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className="sidebar__user">
          <Avatar name={user?.full_name ?? '—'} />
          <div className="sidebar__user-info">
            <span className="sidebar__user-name">{user?.full_name ?? '—'}</span>
            <span className="sidebar__user-role">{user ? USER_ROLE_LABEL[user.role] : ''}</span>
          </div>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="row gap-3 items-center">
            <button
              type="button"
              className="icon-btn topbar__menu-btn"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="Menyu"
              aria-expanded={menuOpen}
            >
              <Menu size={18} />
            </button>

            {canSearch ? (
              <div className="relative" ref={searchRef}>
                <div className="topbar__search">
                  <Search size={18} aria-hidden />
                  <input
                    type="search"
                    placeholder="Qidirish: mahsulot, mijoz, sotuv"
                    aria-label="Qidirish"
                    value={searchInput}
                    onChange={(e) => { setSearchInput(e.target.value); setSearchOpen(true); }}
                    onFocus={() => setSearchOpen(true)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') { setSearchOpen(false); (e.target as HTMLInputElement).blur(); }
                    }}
                  />
                </div>

                {searchOpen && searchHasQuery ? (
                  <div
                    className="absolute left-0 top-full z-50 mt-2 w-[360px] max-h-[420px] overflow-y-auto"
                    style={{
                      background: 'var(--bg-surface)', border: '1px solid var(--border)',
                      borderRadius: 'var(--r-lg)', boxShadow: 'var(--sh-lg)',
                    }}
                    role="listbox"
                  >
                    {searchLoading ? (
                      <p className="t-caption muted p-4">Qidirilmoqda...</p>
                    ) : totalResults === 0 ? (
                      <p className="t-caption muted p-4">Hech narsa topilmadi.</p>
                    ) : (
                      <div className="flex flex-col gap-1 p-2">
                        {searchResults && searchResults.products.length > 0 ? (
                          <SearchGroup title="Mahsulotlar">
                            {searchResults.products.map((p) => (
                              <button
                                key={`p-${p.id}`}
                                type="button"
                                className="flex w-full flex-col gap-0.5 rounded-md px-3 py-2 text-left transition-colors hover:bg-[var(--neutral-50)] cursor-pointer"
                                onClick={() => goTo(`/products/${p.id}`)}
                              >
                                <span className="t-small" style={{ color: 'var(--text-primary)' }}>{p.name}</span>
                                <span className="t-caption muted">{p.sku}</span>
                              </button>
                            ))}
                          </SearchGroup>
                        ) : null}

                        {searchResults && searchResults.customers.length > 0 ? (
                          <SearchGroup title="Mijozlar">
                            {searchResults.customers.map((c) => (
                              <button
                                key={`c-${c.id}`}
                                type="button"
                                className="flex w-full flex-col gap-0.5 rounded-md px-3 py-2 text-left transition-colors hover:bg-[var(--neutral-50)] cursor-pointer"
                                onClick={() => goTo('/customers')}
                              >
                                <span className="t-small" style={{ color: 'var(--text-primary)' }}>{c.full_name}</span>
                                <span className="t-caption muted">{c.phone ?? c.email ?? ''}</span>
                              </button>
                            ))}
                          </SearchGroup>
                        ) : null}

                        {searchResults && searchResults.orders.length > 0 ? (
                          <SearchGroup title="Sotuvlar">
                            {searchResults.orders.map((o) => (
                              <button
                                key={`o-${o.id}`}
                                type="button"
                                className="flex w-full flex-col gap-0.5 rounded-md px-3 py-2 text-left transition-colors hover:bg-[var(--neutral-50)] cursor-pointer"
                                onClick={() => goTo(`/orders/${o.id}`)}
                              >
                                <span className="t-small" style={{ color: 'var(--text-primary)' }}>{o.order_number}</span>
                                <span className="t-caption muted">{o.customer?.full_name ?? ''}</span>
                              </button>
                            ))}
                          </SearchGroup>
                        ) : null}
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="topbar__actions">
            {canSeeLowStock ? (
              <div className="relative" ref={notifRef}>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Bildirishnomalar"
                  aria-expanded={notifOpen}
                  onClick={() => setNotifOpen((v) => !v)}
                >
                  <Bell size={18} />
                  {lowStockTotal > 0 ? <span className="badge-dot" /> : null}
                </button>

                {notifOpen ? (
                  <div
                    className="absolute right-0 top-full z-50 mt-2 w-[320px] max-h-[400px] overflow-y-auto"
                    style={{
                      background: 'var(--bg-surface)', border: '1px solid var(--border)',
                      borderRadius: 'var(--r-lg)', boxShadow: 'var(--sh-lg)',
                    }}
                  >
                    <div className="p-3" style={{ borderBottom: '1px solid var(--border)' }}>
                      <span className="t-small" style={{ fontWeight: 600 }}>Bildirishnomalar</span>
                    </div>
                    {lowStockItems.length === 0 ? (
                      <p className="t-caption muted p-4">Hozircha bildirishnoma yo'q.</p>
                    ) : (
                      <div className="flex flex-col">
                        {lowStockItems.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            className="flex w-full flex-col gap-0.5 rounded-md px-3 py-2 text-left transition-colors hover:bg-[var(--neutral-50)] cursor-pointer"
                            onClick={() => { setNotifOpen(false); navigate(`/products/${p.id}`); }}
                          >
                            <span className="t-small" style={{ color: 'var(--text-primary)' }}>
                              {p.name} — qoldiq kam
                            </span>
                            {p.stock_level ? (
                              <Badge className={STOCK_LEVEL_BADGE[p.stock_level]}>
                                {STOCK_LEVEL_LABEL[p.stock_level]}
                              </Badge>
                            ) : null}
                          </button>
                        ))}
                      </div>
                    )}
                    <button
                      type="button"
                      className="t-small flex w-full items-center justify-center rounded-md px-3 py-2 text-center transition-colors hover:bg-[var(--neutral-50)] cursor-pointer"
                      style={{ borderTop: '1px solid var(--border)', fontWeight: 600 }}
                      onClick={() => { setNotifOpen(false); navigate('/products'); }}
                    >
                      Barcha mahsulotlarni ko'rish ({lowStockTotal})
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}

            <button type="button" className="icon-btn" aria-label="Yordam" onClick={() => setHelpOpen(true)}>
              <CircleHelp size={18} />
            </button>

            <button type="button" className="icon-btn" onClick={handleLogout} aria-label="Chiqish" title="Chiqish">
              <LogOut size={18} />
            </button>
            <Avatar name={user?.full_name ?? '—'} />
          </div>
        </header>

        <main className="content">
          <SubscriptionBanner />
          <Outlet />
        </main>
      </div>

      <Modal open={helpOpen} onClose={() => setHelpOpen(false)} title="Yordam">
        <div className="flex flex-col gap-4">
          <div>
            <p className="t-small" style={{ fontWeight: 600, marginBottom: 6 }}>Tezkor maslahatlar</p>
            <ul className="flex flex-col gap-1 t-small muted" style={{ paddingLeft: 18, listStyle: 'disc' }}>
              <li>Yuqoridagi qidiruv orqali mahsulot, mijoz yoki sotuvni tez toping.</li>
              <li>Qo'ng'iroq belgisi — kritik qoldiqdagi mahsulotlar haqida ogohlantiradi.</li>
              <li>Huquqingiz yetarli bo'lmagan amallar menyuda umuman ko'rinmaydi.</li>
            </ul>
          </div>
          <div>
            <p className="t-small" style={{ fontWeight: 600, marginBottom: 6 }}>Yordam uchun murojaat</p>
            <div className="flex flex-col gap-2">
              <span className="t-small flex items-center gap-2">
                <Phone size={14} /> +998 71 200 00 00
              </span>
              <span className="t-small flex items-center gap-2">
                <Mail size={14} /> support@binokor.uz
              </span>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function SearchGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="t-caption muted" style={{ padding: '4px 10px' }}>{title}</span>
      {children}
    </div>
  );
}
