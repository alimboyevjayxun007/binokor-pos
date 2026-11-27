/**
 * A.1 (SA-PANEL-SPEC.md) — superadmin paneli uchun ALOHIDA layout,
 * mavjud `AppLayout` EMAS.
 *
 * Sabab: `AppLayout.tsx` ichida `useLowStockProducts(5)` (41-qator atrofi)
 * VA `useGlobalSearch` (`/products`, `/customers`, `/orders` so'rovlari)
 * MOUNT bo'lishi bilan ishga tushadi — SUPERADMIN tokeni bilan bu
 * so'rovlar SA-09 bo'yicha HAR DOIM 403 qaytaradi (do'kon-skopli
 * endpointlar, SUPERADMIN "storeId=null"). Bu yerda markup
 * (`.app-shell`/`.sidebar`/`.topbar`/`.main`/`.content` — `shell.css`dan,
 * o'zgarishsiz) qayta ishlatiladi, LEKIN do'kon-skopli so'rov yuboradigan
 * qidiruv/bildirishnoma qismlari UMUMAN YOZILMAYDI — "shartli o'chirish"
 * (`enabled: !isSuperadmin`) o'rniga chaqiruv joyining o'zi yo'q, demak
 * 403 xavfi STRUKTURAVIY ravishda yo'qoladi (NUQSONLAR-REGISTRI 1.4/1.6
 * xato sinfining oldini olish).
 */
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Building2, CircleHelp, LayoutGrid, LogOut, ScrollText, Users } from 'lucide-react';
import { cn } from '@/shared/lib/cn';
import { useAuth } from '@/features/auth/auth.store';
import { Avatar, toast } from '@/shared/ui';

const NAV_ITEMS = [
  { to: '/superadmin', label: 'Boshqaruv paneli', icon: LayoutGrid, end: true },
  { to: '/superadmin/stores', label: "Do'konlar", icon: Building2 },
  { to: '/superadmin/users', label: 'Foydalanuvchilar', icon: Users },
  { to: '/superadmin/audit', label: '(barcha do\'konlar)', icon: ScrollText, fullLabel: "Audit (barcha do'konlar)" },
];

export function SuperadminLayout() {
  const user = useAuth((s) => s.user);
  const logout = useAuth((s) => s.logout);
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    toast.info('Tizimdan chiqdingiz');
    navigate('/login', { replace: true });
  }

  return (
    <div className="app-shell">
      <aside className="sidebar sidebar--open">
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

        <nav className="sidebar__nav" aria-label="Superadmin navigatsiyasi">
          <div className="nav-group-label">Superadmin</div>
          {NAV_ITEMS.map(({ to, label, icon: Icon, end, fullLabel }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) => cn('nav-item', isActive && 'nav-item--active')}
              title={fullLabel ?? label}
            >
              <Icon size={20} aria-hidden />
              <span>{fullLabel ?? label}</span>
            </NavLink>
          ))}
          <NavLink
            to="/privacy"
            className={({ isActive }) => cn('nav-item', isActive && 'nav-item--active')}
            title="Maxfiylik siyosati"
          >
            <CircleHelp size={20} aria-hidden />
            <span>Maxfiylik siyosati</span>
          </NavLink>
        </nav>

        <div className="sidebar__user">
          <Avatar name={user?.full_name ?? '—'} />
          <div className="sidebar__user-info">
            <span className="sidebar__user-name">{user?.full_name ?? '—'}</span>
            <span className="sidebar__user-role">Super administrator</span>
          </div>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="row gap-3 items-center">
            <span className="t-body-strong">Superadmin paneli</span>
          </div>

          <div className="topbar__actions">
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

export default SuperadminLayout;
