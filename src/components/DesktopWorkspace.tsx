import { createContext, Fragment, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Capacitor } from '@capacitor/core';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { FiSliders, FiArchive, FiBox, FiEdit2, FiGrid, FiHeadphones, FiLayers, FiPackage, FiSettings, FiShoppingBag, FiShoppingCart, FiStar, FiUser } from 'react-icons/fi';
import { useAuth } from '../context/AuthContext';
import './DesktopWorkspace.css';

const WorkspaceContext = createContext(false);

const navigation = [
  { label: 'Products', path: '/', icon: FiPackage },
  { label: 'Catalogues', path: '/catalogues', icon: FiGrid },
  { label: 'Orders', path: '/orders', icon: FiShoppingCart },
  { label: 'Online Store', path: '/store', icon: FiShoppingBag },
  { label: 'Warehouse', path: '/warehouse', icon: FiBox },
  { label: 'Categories', path: '/manage-categories', icon: FiLayers },
  { label: 'Manage Variants', path: '/manage-variants', icon: FiSliders },
  { label: 'Shelf', path: '/shelf', icon: FiArchive },
  { label: 'Settings', path: '/settings', icon: FiSettings },
];

function isActive(pathname: string, path: string) {
  if (path === '/') return pathname === '/' || pathname === '/create' || pathname === '/create-bulk';
  if (path === '/settings') return pathname === path || (pathname.startsWith('/settings/') && !pathname.startsWith('/settings/pro'));
  return pathname === path || pathname.startsWith(`${path}/`);
}

export default function DesktopWorkspace({ children }: { children: ReactNode }) {
  const nested = useContext(WorkspaceContext);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [bulkEditorOpen, setBulkEditorOpen] = useState(false);

  useEffect(() => {
    const onBulkEditorChange = (event: Event) => setBulkEditorOpen((event as CustomEvent<boolean>).detail);
    window.addEventListener('desktop-bulk-editor-change', onBulkEditorChange);
    return () => window.removeEventListener('desktop-bulk-editor-change', onBulkEditorChange);
  }, []);

  if (nested || Capacitor.isNativePlatform()) return <>{children}</>;

  const name = user?.displayName || user?.email || 'Your account';

  const openBulkEditor = () => navigate('/', { state: { openBulkEditor: true } });

  return (
    <WorkspaceContext.Provider value>
      <div className="desktop-workspace">
        <aside className="desktop-workspace__sidebar" aria-label="Workspace navigation">
          <Link to="/" className="desktop-workspace__brand">
            <img src="https://cdn.builder.io/api/v1/image/assets%2F4b59de728c4149beae05f37141fcdb10%2Ff76700758c784ae1b7f01d6405d61f53?format=webp&width=800" alt="" />
            <span>CatShare<small>SELLER WORKSPACE</small></span>
          </Link>
          <div className="desktop-workspace__nav-label">WORKSPACE</div>
          <nav className="desktop-workspace__nav">
            {navigation.map(({ label, path, icon: Icon }) => {
              const active = !bulkEditorOpen && isActive(pathname, path);
              return (
                <Fragment key={path}>
                  {path === '/settings' && (
                    <button type="button" onClick={openBulkEditor} className={bulkEditorOpen ? 'is-active' : ''} aria-current={bulkEditorOpen ? 'page' : undefined}>
                      <FiEdit2 aria-hidden="true" /> <span>Bulk Editor</span>
                    </button>
                  )}
                  <Link to={path} onClick={() => window.dispatchEvent(new Event('desktop-sidebar-navigate'))} className={active ? 'is-active' : ''} aria-current={active ? 'page' : undefined}>
                    <Icon aria-hidden="true" /> <span>{label}</span>
                  </Link>
                </Fragment>
              );
            })}
            <a href="mailto:support@catshare.app">
              <FiHeadphones aria-hidden="true" /> <span>Support</span>
            </a>
          </nav>
          <div className="desktop-workspace__sidebar-bottom">
            <Link to="/settings/pro" className={`desktop-workspace__plan ${pathname.startsWith('/settings/pro') ? 'is-active' : ''}`}>
              <FiStar aria-hidden="true" /> <span><strong>CatShare Pro</strong><small>Explore your plan</small></span><span aria-hidden="true">›</span>
            </Link>
            <Link to="/account" className="desktop-workspace__account">
              <span className="desktop-workspace__avatar">{name.charAt(0).toUpperCase()}</span>
              <span><strong>{name}</strong><small>Account settings</small></span>
              <FiUser aria-hidden="true" />
            </Link>
          </div>
        </aside>
        <div className="desktop-workspace__main">
          <div className="desktop-workspace__content">{children}</div>
        </div>
      </div>
    </WorkspaceContext.Provider>
  );
}
