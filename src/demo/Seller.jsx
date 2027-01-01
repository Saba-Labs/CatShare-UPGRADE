import React,{lazy,Suspense,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {HashRouter,Routes,Route,Navigate,useParams} from 'react-router-dom';
import '../index.css';
import CatalogueApp from '../CatalogueApp';
import {ThemeProvider} from '../context/ThemeContext';
import {NetworkStatusProvider} from '../context/NetworkStatusContext';
import {ToastProvider} from '../context/ToastContext';
import {ToastContainer} from '../components/ToastContainer';
import ErrorBoundary from '../components/ErrorBoundary';
import SettingsLayout from '../components/SettingsLayout';
import DesktopWorkspace from '../components/DesktopWorkspace';
import {initializeFieldSystem} from '../config/initializeFields';
import {user} from './identity.js';
import {readProductsWithLegacyFallback,readDeletedProductsWithLegacyFallback} from '../utils/safeStorage';
const CreateProduct = lazy(() => import("../CreateProduct"));
const CreateBulk = lazy(() => import("../pages/CreateBulk"));
const Shelf = lazy(() => import("../Shelf"));
const Retail = lazy(() => import("../Retail"));
const Settings = lazy(() => import("../Settings"));
const AppearanceSettings = lazy(() => import("../pages/AppearanceSettings"));
const ThemesSettings = lazy(() => import("../pages/ThemesSettings"));
const WatermarkSettings = lazy(() => import("../pages/WatermarkSettings"));
const FieldsSettings = lazy(() => import("../pages/FieldsSettings"));
const CurrencySettings = lazy(() => import("../pages/CurrencySettings"));
const ManageVariants = lazy(() => import("../variants/ManageVariants"));
const ManageCategories = lazy(() => import("../ManageCategories"));
const ProInfo = lazy(() => import("../pages/ProInfo"));
const ProSubscriptionManage = lazy(() => import("../pages/ProSubscriptionManage"));
const Account = lazy(() => import("../pages/Account"));
const Orders = lazy(() => import("../pages/Orders"));
const StoreView=lazy(()=>import('../pages/StoreView'));
const Store = lazy(() => import("../pages/Store"));
const StoreDashboard = lazy(() => import("../pages/store/StoreDashboard"));
const StoreSettings = lazy(() => import("../pages/store/StoreSettings"));
const BusinessProfile = lazy(() => import("../pages/store/BusinessProfile"));
const Payments = lazy(() => import("../pages/store/Payments"));
const Shipping = lazy(() => import("../pages/store/Shipping"));
const Checkout = lazy(() => import("../pages/store/Checkout"));
const CustomDomain = lazy(() => import("../pages/store/CustomDomain"));
const Analytics = lazy(() => import("../pages/store/Analytics"));
const Marketing = lazy(() => import("../pages/store/Marketing"));
const StoreIntegrations = lazy(() => import("../pages/store/Integrations"));
const Security = lazy(() => import("../pages/store/Security"));
const CreateOrder = lazy(() => import("../pages/CreateOrder"));
const OrderDetail = lazy(() => import("../pages/OrderDetail"));
const HomepageEditorPage = lazy(() => import("../pages/HomepageEditorPage"));
const RazorpayIntegrationPage = lazy(() => import("../integrations/pages/RazorpayIntegrationPage"));
const ShiprocketIntegrationPage = lazy(() => import("../integrations/pages/ShiprocketIntegrationPage"));
const WarehouseRoutes = lazy(() => import("../pages/warehouse/WarehouseRoutes"));

import {rows} from './localClient.js';
import {localGetHomepageConfig} from '../services/homepageLocalStore';
import {collectionPagePath} from '../utils/websiteStorefront';

initializeFieldSystem();

function VisitorShop(){
  const {slug,'*':page}=useParams();
  if(!page && !localGetHomepageConfig(rows('stores')[0].id)?.publishedLayout){
    return <Navigate to={collectionPagePath(slug,false)} replace/>;
  }
  return <StoreView/>;
}

function Workspace(){
 const [products,setProducts]=useState(()=>readProductsWithLegacyFallback(user.uid));
 const [deletedProducts,setDeletedProducts]=useState(()=>readDeletedProductsWithLegacyFallback(user.uid));
 const [darkMode,setDarkMode]=useState(false);
 const [isRendering,setIsRendering]=useState(false);
 const [renderResult,setRenderResult]=useState(null);
 const [renderProgress,setRenderProgress]=useState(0);
 const [renderingTotal,setRenderingTotal]=useState(0);
 const [showTutorial,setShowTutorial]=useState(false);
 const startupPhase='done',catalogueFirstLoadSettled=true,startupStatusText='',imageMap={};
 return <><ToastContainer/><Suspense fallback={<p>Loading…</p>}><Routes>
        <Route
          path="/"
          element={
            <DesktopWorkspace>
              <CatalogueApp
                products={products}
                setProducts={setProducts}
                deletedProducts={deletedProducts}
                setDeletedProducts={setDeletedProducts}
                darkMode={darkMode}
                setDarkMode={setDarkMode}
                isRendering={isRendering}
                setIsRendering={setIsRendering}
                renderProgress={renderProgress}
                setRenderProgress={setRenderProgress}
                renderingTotal={renderingTotal}
                setRenderingTotal={setRenderingTotal}
                renderResult={renderResult}
                setRenderResult={setRenderResult}
                showTutorial={showTutorial}
                setShowTutorial={setShowTutorial}
                startupPhase={startupPhase}
                catalogueFirstLoadSettled={catalogueFirstLoadSettled}
                startupStatusText={startupStatusText}
              />
            </DesktopWorkspace>
          }
        >
          {/* Leaf routes must have an element or RR warns; Catalogue UI lives outside <Outlet />. */}
          <Route index element={<></>} />
          <Route path="catalogues" element={<></>} />
          <Route
            path="manage-categories"
            element={
              <DesktopWorkspace>
                <ManageCategories />
              </DesktopWorkspace>
            }
          />
        </Route>
        <Route path="/manage-variants" element={<DesktopWorkspace><ManageVariants /></DesktopWorkspace>} />
        <Route
          path="/create"
          element={
            <DesktopWorkspace>
              <CreateProduct />
            </DesktopWorkspace>
          }
        />
        <Route
          path="/create-bulk"
          element={
            <DesktopWorkspace>
              <CreateBulk />
            </DesktopWorkspace>
          }
        />
        <Route
          path="/shelf"
          element={
            <DesktopWorkspace>
              <Shelf
                deletedProducts={deletedProducts}
                setDeletedProducts={setDeletedProducts}
                setProducts={setProducts}
                products={products}
                imageMap={imageMap}
                user={user}
              />
            </DesktopWorkspace>
          }
        />
        <Route
          path="/retail"
          element={
            <DesktopWorkspace>
              <Retail products={products} />
            </DesktopWorkspace>
          }
        />
        <Route
          path="/settings"
          element={
            <DesktopWorkspace>
              <SettingsLayout />
            </DesktopWorkspace>
          }
        >
          <Route
            index
            element={
              <Settings
                darkMode={darkMode}
                setDarkMode={setDarkMode}
                products={products}
                setProducts={setProducts}
                deletedProducts={deletedProducts}
                setDeletedProducts={setDeletedProducts}
                isRendering={isRendering}
                setIsRendering={setIsRendering}
                renderProgress={renderProgress}
                setRenderProgress={setRenderProgress}
                showTutorial={showTutorial}
                setShowTutorial={setShowTutorial}
              />
            }
          />
          <Route path="appearance" element={<AppearanceSettings darkMode={darkMode} setDarkMode={setDarkMode} />} />
          <Route path="themes" element={<ThemesSettings />} />
          <Route path="watermark" element={<WatermarkSettings />} />
          <Route path="fields" element={<FieldsSettings />} />
          <Route path="currency" element={<CurrencySettings />} />
          <Route path="account" element={<Account />} />
          <Route path="pro" element={<ProInfo />} />
          <Route path="pro/manage" element={<ProSubscriptionManage />} />
        </Route>
        <Route path="/account" element={<Navigate to="/settings/account" replace />} />
        <Route
          path="/orders"
          element={
            <DesktopWorkspace>
              <Orders />
            </DesktopWorkspace>
          }
        />
        {/* Old Store route - kept for backwards compatibility */}
        <Route
          path="/store-legacy"
          element={
            <DesktopWorkspace>
              <Store />
            </DesktopWorkspace>
          }
        />

        {/* New Modular Store Routes */}
        <Route
          path="/store"
          element={
            <DesktopWorkspace>
              <StoreDashboard />
            </DesktopWorkspace>
          }
        />
        <Route
          path="/store/settings"
          element={
            <DesktopWorkspace>
              <StoreSettings />
            </DesktopWorkspace>
          }
        />
        <Route
          path="/store/business"
          element={
            <DesktopWorkspace>
              <BusinessProfile />
            </DesktopWorkspace>
          }
        />
        <Route
          path="/store/payments"
          element={
            <DesktopWorkspace>
              <Payments />
            </DesktopWorkspace>
          }
        />
        <Route
          path="/store/shipping"
          element={
            <DesktopWorkspace>
              <Shipping />
            </DesktopWorkspace>
          }
        />
        <Route
          path="/store/checkout"
          element={
            <DesktopWorkspace>
              <Checkout />
            </DesktopWorkspace>
          }
        />
        <Route
          path="/store/domain"
          element={
            <DesktopWorkspace>
              <CustomDomain />
            </DesktopWorkspace>
          }
        />
        <Route
          path="/store/analytics"
          element={
            <DesktopWorkspace>
              <Analytics />
            </DesktopWorkspace>
          }
        />
        <Route
          path="/store/marketing"
          element={
            <DesktopWorkspace>
              <Marketing />
            </DesktopWorkspace>
          }
        />
        <Route
          path="/store/integrations"
          element={
            <DesktopWorkspace>
              <StoreIntegrations />
            </DesktopWorkspace>
          }
        />
        <Route
          path="/store/security"
          element={
            <DesktopWorkspace>
              <Security />
            </DesktopWorkspace>
          }
        />

        {/* Preserve existing homepage editor and custom domain routes */}
        <Route
          path="/store/homepage"
          element={
            <DesktopWorkspace>
              <HomepageEditorPage />
            </DesktopWorkspace>
          }
        />
        <Route
          path="/store/custom-domain"
          element={<Navigate to="/store/domain" replace />}
        />
        <Route
          path="/store/checkout-settings"
          element={<Navigate to="/store/checkout" replace />}
        />
        <Route
          path="/store/integrations/razorpay"
          element={
            <DesktopWorkspace>
              <RazorpayIntegrationPage />
            </DesktopWorkspace>
          }
        />
        <Route
          path="/store/integrations/shiprocket"
          element={
            <DesktopWorkspace>
              <ShiprocketIntegrationPage />
            </DesktopWorkspace>
          }
        />
        <Route
          path="/warehouse/*"
          element={
            <DesktopWorkspace>
              <WarehouseRoutes />
            </DesktopWorkspace>
          }
        />
        <Route
          path="/create-order"
          element={
            <DesktopWorkspace>
              <CreateOrder />
            </DesktopWorkspace>
          }
        />
        <Route
          path="/orders/:id"
          element={
            <DesktopWorkspace>
              <OrderDetail />
            </DesktopWorkspace>
          }
        />

 <Route path="/store/:slug/*" element={<VisitorShop/>}/>
 <Route path="*" element={<Navigate to="/" replace/>}/>
 </Routes></Suspense></>;
}
createRoot(document.getElementById('root')).render(<ErrorBoundary><ThemeProvider><ToastProvider><NetworkStatusProvider><HashRouter><Workspace/></HashRouter></NetworkStatusProvider></ToastProvider></ThemeProvider></ErrorBoundary>);
