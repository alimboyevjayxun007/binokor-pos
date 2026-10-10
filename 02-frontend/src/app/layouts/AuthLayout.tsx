/**
 * Kirish va ro'yxatdan o'tish sahifalari uchun karkas.
 * Markup 1-bosqichdagi `01-kirish.html` maketidan olingan split-screen.
 */
import { Outlet } from 'react-router-dom';
import { Building2, LineChart, ShoppingCart, Warehouse } from 'lucide-react';

const BENEFITS = [
  { icon: Warehouse, text: 'Real vaqtda ombor qoldiqlari' },
  { icon: ShoppingCart, text: "Sotuv va to'lovlar nazorati" },
  { icon: LineChart, text: 'Batafsil hisobotlar va tahlil' },
] as const;

export function AuthLayout() {
  return (
    <div className="auth-shell">
      <aside className="auth-side">
        <div className="sidebar__logo">
          <div className="sidebar__logo-mark" aria-hidden>
            <Building2 size={18} />
          </div>
          <span className="sidebar__logo-text">BINOKOR</span>
        </div>

        <div className="auth-side__middle">
          <h2 className="auth-hero__title">
            Qurilish materiallari savdosi va ombor hisobi — bitta tizimda
          </h2>
          <ul className="auth-benefits">
            {BENEFITS.map(({ icon: Icon, text }) => (
              <li key={text} className="auth-benefit">
                <span className="auth-benefit__icon" aria-hidden>
                  <Icon size={18} />
                </span>
                <span className="auth-benefit__text">{text}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="auth-side__footer">
          © 2026 BINOKOR · Toshkent axborot texnologiyalari universiteti
        </p>
      </aside>

      <main className="auth-main">
        <Outlet />
      </main>
    </div>
  );
}
