/**
 * Ilovaning asosiy karkasi — sidebar + topbar + kontent.
 * Markup 1-bosqichdagi `frames/_partials.html` kanonik skeletidan olingan.
 */
import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  ArrowDownUp, Bell, Building2, CircleHelp, FolderTree, LayoutGrid, LineChart,
  LogOut, Menu, Package, Search, Settings, ShoppingCart, Users, Warehouse,
} from 'lucide-react';
import { cn } from '@/shared/lib/cn';
import { USER_ROLE_LABEL } from '@/shared/types/domain';
import type { User, UserRole } from '@/shared/types/domain';
import { useAuth } from '@/features/auth/auth.store';
import { Avatar, toast } from '@/shared/ui';

interface NavEntry {
  to: string;
  label: string;
  icon: typeof LayoutGrid;
  /** Shu rollar uchun ko'rinadi; bo'sh bo'lsa — hammaga */
  roles?: UserRole[];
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
      { to: '/', label: 'Boshqaruv paneli', icon: LayoutGrid, end: true },
      { to: '/orders', label: 'Sotuvlar', icon: ShoppingCart },
      { to: '/customers', label: 'Mijozlar', icon: Users },
    ],
  },
  {
    label: 'Ombor',
    items: [
      { to: '/products', label: 'Mahsulotlar', icon: Package },
      { to: '/warehouse', label: 'Ombor qoldiqlari', icon: Warehouse, end: true },
      { to: '/warehouse/movements', label: 'Kirim / Chiqim', icon: ArrowDownUp },
    ],
  },
  {
    label: 'Boshqaruv',
    items: [
      { to: '/reports', label: 'Hisobotlar', icon: LineChart, roles: ['ADMIN', 'MENEJER'] },
      { to: '/categories', label: 'Kategoriyalar', icon: FolderTree, roles: ['ADMIN', 'MENEJER'] },
      { to: '/suppliers', label: 'Yetkazib beruvchilar', icon: Building2, roles: ['ADMIN', 'MENEJER'] },
      { to: '/users', label: 'Foydalanuvchilar', icon: Users, roles: ['ADMIN'] },
      { to: '/profile', label: 'Profil va sozlamalar', icon: Settings },
    ],
  },
];

function visibleGroups(user: User | null): NavGroup[] {
  return NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => !item.roles || (user && item.roles.includes(user.role))),
  })).filter((group) => group.items.length > 0);
}

export function AppLayout() {
  const user = useAuth((s) => s.user);
  const logout = useAuth((s) => s.logout);
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  // Mobil menyu marshrut almashganda yopiladi. Buni effekt bilan emas, havola
  // bosilgan joyda bajaramiz — effekt qo'shimcha render sikliga sabab bo'lardi.
  const closeMenu = () => setMenuOpen(false);

  async function handleLogout() {
    await logout();
    toast.info('Tizimdan chiqdingiz');
    navigate('/login', { replace: true });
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
          <div className="sidebar__logo-mark" aria-hidden>
            <Building2 size={18} />
          </div>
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
            <div className="topbar__search">
              <Search size={18} aria-hidden />
              <input type="search" placeholder="Qidirish: mahsulot, mijoz, sotuv" aria-label="Qidirish" />
            </div>
          </div>

          <div className="topbar__actions">
            <button type="button" className="icon-btn" aria-label="Bildirishnomalar">
              <Bell size={18} />
              <span className="badge-dot" />
            </button>
            <button type="button" className="icon-btn" aria-label="Yordam">
              <CircleHelp size={18} />
            </button>
            <button type="button" className="icon-btn" onClick={handleLogout} aria-label="Chiqish" title="Chiqish">
              <LogOut size={18} />
            </button>
            <Avatar name={user?.full_name ?? '—'} />
          </div>
        </header>

        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
