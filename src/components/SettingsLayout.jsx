import { NavLink, Outlet } from "react-router-dom";
import { FiHome, FiSun, FiLayout, FiDroplet, FiSliders, FiDollarSign, FiStar, FiUser } from "react-icons/fi";
import "./SettingsDesktop.css";

const SETTINGS_NAV = [
  { label: "Overview", to: "/settings", icon: FiHome, end: true },
  { label: "Appearance", to: "/settings/appearance", icon: FiSun },
  { label: "Themes", to: "/settings/themes", icon: FiLayout },
  { label: "Watermark", to: "/settings/watermark", icon: FiDroplet },
  { label: "Product Fields", to: "/settings/fields", icon: FiSliders },
  { label: "Currency", to: "/settings/currency", icon: FiDollarSign },
  { label: "Account", to: "/settings/account", icon: FiUser },
  { label: "CatShare Pro", to: "/settings/pro", icon: FiStar },
];

export default function SettingsLayout() {
  return (
    <div className="sd-shell">
      <aside className="sd-shell__nav hidden lg:flex" aria-label="Settings navigation">
        <div className="sd-shell__nav-label">SETTINGS</div>
        {SETTINGS_NAV.map(({ label, to, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) => `sd-shell__link${isActive ? " is-active" : ""}`}
          >
            <Icon aria-hidden="true" />
            <span>{label}</span>
          </NavLink>
        ))}
      </aside>
      <div className="sd-shell__content">
        <Outlet />
      </div>
    </div>
  );
}
