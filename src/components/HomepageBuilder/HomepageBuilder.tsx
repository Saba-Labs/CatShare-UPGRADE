import {footerShowsLinkColumns} from '../../config/footerVariants';
import {isStorePage, linkStorePage} from './storePages';
import {organizePageMenus, upgradeSavedEssentials, brandKit, essentialsKit, pageBlocks, placePage, uniquePath, type PageRequest} from './pageStudio';
import { CoverContext, useCategoryCovers } from '../../hooks/useCategoryCovers';
import { publishedCovers } from '../../utils/categoryCovers';
import { protectedSave } from '../../services/recovery';
import { deltaEnabled } from '../../services/catalogueTransport';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { v4 as uuid } from 'uuid';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { useHomepageBuilder } from '../../hooks/useHomepageBuilder';
import type { FreeformElementType, FreeformSection } from '../../types/homepage';
import { createFreeformElement } from '../../utils/freeformElements';

import { useResponsiveBuilder } from '../../hooks/useResponsiveBuilder';
import {
  loadEditorConfig,
  createHomepageConfig,
  ensureHomepageConfig,
  commitEditorLayout,
  USE_LOCAL_HOMEPAGE_STORE,
} from '../../services/homepageService';
import { isPersistedHomepageConfigId } from '../../utils/homepageConfigId';
import { buildStorefrontUrl } from '../../utils/storefrontDomain';
import { homepageLayoutsEqual } from '../../utils/homepagePublish';
import {
  createEmptyHomepageLayout,
  createDefaultWebsiteModeConfig,
  normalizeHomepageLayoutForWebsiteMode,
  SITE_ANNOUNCEMENT_SELECTION_ID,
} from '../../config/homepageBuilderConfig';
import {
  getActiveSiteAnnouncementMessages,
  normalizeSiteAnnouncementSlots,
} from '../../utils/siteAnnouncementMessages';
import type { ProductWithCatalogueData } from '../../config/catalogueProductUtils';
import type { StorePublic } from '../../services/storeService';
import { HomepageConfig, HomepageLayout, ThemeSettings, WebsiteModeConfig } from '../../types/homepage';
import { getSymbolForCurrencyCode } from '../../utils/currencyUtils';
import BuilderProductPageOverlay from './BuilderProductPageOverlay';
import BuilderCategoryPageOverlay, { type BuilderPreviewCategory } from './BuilderCategoryPageOverlay';
import { getWebsiteTemplate, type WebsiteTemplateId } from '../../config/websiteTemplates';
import { getSiteTheme, syncSiteThemeAcrossPages } from '../../utils/websiteSiteTheme';
import {
  BUSINESS_PROFILE_UPDATED_EVENT,
  businessProfilePatchFromSiteSettings,
  hydrateSiteSettingsFromBusinessProfile,
  mergeThemeSeoWithSeller,
  mergeThemeSiteSettingsWithSeller,
  patchCachedBusinessProfile,
  readCachedBusinessProfile,
  siteSettingsPatchFromBusinessProfile,
} from '../../utils/businessProfileStorefront';
import type { BusinessProfile } from '../../config/businessProfile';
import { syncUserSettings } from '../../services/supabaseSync';
import { isOfflineBuilderMode } from '../../config/offlineBuilder';
import BuilderMobileGate from './BuilderMobileGate';
import BuilderToolbar, { ViewportSize } from './BuilderToolbar';
import BuilderSidebar, { SidebarTab } from './BuilderSidebar';
import BuilderDndProvider from './dnd/BuilderDndProvider';
import GridCanvas from './GridCanvas';
import PreviewPane from './PreviewPane';
import { BuilderMediaProvider } from './media/BuilderMediaContext';
import { BuilderCatalogueProvider } from './catalogue/BuilderCatalogueContext';
import CookThemeWizard from './CookThemeWizard';
import { canEditBlush } from '../../urbanKid/access';
import BrandEditor from '../../urbanKid/BrandEditor';
import { isBrandStore } from '../../urbanKid/policy';
import './HomepageBuilder.css';

interface HomepageBuilderProps {
  storeId: string;
  storeSlug?: string;
  sellerUserId?: string;
  store?: StorePublic | null;
  catalogues?: import('../../config/catalogueConfig').Catalogue[];
  catalogueId?: string;
  currencyCode?: string;
  storeWhatsapp?: string | null;
  onClose?: () => void;
}

export default function HomepageBuilder({
  storeId,
  storeSlug,
  sellerUserId,
  store,
  catalogues,
  catalogueId,
  currencyCode,
  storeWhatsapp,
  onClose,
}: HomepageBuilderProps) {
  const { showToast } = useToast();
  const { user } = useAuth();
  const { state, actions } = useHomepageBuilder();
  const covers = useCategoryCovers(user?.uid === sellerUserId ? sellerUserId : undefined);
  const [coverIds,setCoverIds] = useState<string[] | null>(null);
  const responsiveState = useResponsiveBuilder();
  const [config, setConfig] = useState<HomepageConfig | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [shopOpen, setShopOpen] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('insert');
  const [editingPageId, setEditingPageId] = useState('home');
  const [viewport, setViewport] = useState<ViewportSize>('desktop');
  const [isPublishing, setIsPublishing] = useState(false);
  const [selectedFreeformElementId, setSelectedFreeformElementId] = useState<string | null>(null);
  const [previewProduct, setPreviewProduct] = useState<ProductWithCatalogueData | null>(null);
  const [previewCategory, setPreviewCategory] = useState<BuilderPreviewCategory | null>(null);
  const [cookThemeOpen, setCookThemeOpen] = useState(false);
  const baselineLayoutRef = useRef<HomepageLayout | null>(null);
  const preThemeLayoutRef = useRef<HomepageLayout | null>(null);

  useEffect(() => {
    const faviconUrl =
      state.layout.websiteConfig?.seo?.faviconUrl || state.layout.websiteConfig?.siteSettings?.logoUrl;
    const icon = document.querySelector('link[rel="icon"]') as HTMLLinkElement | null;
    if (!icon || !faviconUrl) return;
    const previousHref = icon.href;
    icon.href = faviconUrl;
    return () => {
      icon.href = previousHref;
    };
  }, [state.layout.websiteConfig?.seo?.faviconUrl, state.layout.websiteConfig?.siteSettings?.logoUrl]);

  const version = useRef<HomepageConfig | null>(null);
  const pending = useRef(Promise.resolve());
  const currentEdit = useRef(state.layout);
  currentEdit.current = state.layout;
  const configPersisted = isPersistedHomepageConfigId(config?.id);

  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const loadConfig = async () => {
      setIsLoading(true);
      setLoadFailed(false);
      version.current = null;
      setConfig(null);
      try {
        const saved = await loadEditorConfig(storeId, controller.signal);
        if (!active) return;
        if (controller.signal.aborted) throw new Error('Editor timed out');
        clearTimeout(timer);
        // Preserve autosave for new stores only after confirming the row is absent.
        const existingConfig = saved ?? await createHomepageConfig(storeId, createEmptyHomepageLayout());
        if (!active) return;
        const normalizedLayout = normalizeHomepageLayoutForWebsiteMode(existingConfig.layout);
        const websiteConfig = organizePageMenus(upgradeSavedEssentials(normalizedLayout.websiteConfig || createDefaultWebsiteModeConfig()));
        const hydratedLayout = {
          ...normalizedLayout,
          websiteConfig: {
            ...websiteConfig,
            siteSettings: hydrateSiteSettingsFromBusinessProfile(websiteConfig.siteSettings),
          },
        };
        version.current = existingConfig;
        setConfig({ ...existingConfig, layout: hydratedLayout });
        actions.setLayout(hydratedLayout);
        baselineLayoutRef.current = JSON.parse(JSON.stringify(hydratedLayout)) as HomepageLayout;
        setEditingPageId('home');
      } catch {
        if (active) setLoadFailed(true);
      } finally {
        clearTimeout(timer);
        if (active) setIsLoading(false);
      }
    };
    void loadConfig();
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [storeId, attempt]);

  const buildDraftLayout = () => {
    const snapshotWebsiteConfig = snapshotCurrentPageIntoWebsiteConfig(
      state.layout.websiteConfig || createDefaultWebsiteModeConfig(),
      state.layout,
      editingPageId
    );
    return {
      ...state.layout,
      websiteConfig: snapshotWebsiteConfig,
    };
  };

  /** Normalized full-site layout for publish + draft vs live comparison. */
  const buildPublishComparableLayout = (layout: HomepageLayout, pageId: string) => {
    const snapshotWebsiteConfig = snapshotCurrentPageIntoWebsiteConfig(
      layout.websiteConfig || createDefaultWebsiteModeConfig(),
      layout,
      pageId
    );
    return normalizeHomepageLayoutForWebsiteMode({
      ...layout,
      websiteConfig: snapshotWebsiteConfig,
      sections: (snapshotWebsiteConfig.pages.home.sections ||
        layout.sections ||
        []) as HomepageLayout['sections'],
      theme: snapshotWebsiteConfig.pages.home.theme || layout.theme,
    });
  };

  const commit = (layout: HomepageLayout, kind: 'draft' | 'auto' | 'publish') => {
    const requested = state.layout;
    const job = pending.current.then(async () => {
      const base = version.current;
      if (!base || base.storeId !== storeId) throw new Error('Reopen this store before saving.');
      if (kind === 'auto' && requested !== currentEdit.current) return false;
      const persisted = configPersisted || USE_LOCAL_HOMEPAGE_STORE
        ? base : await ensureHomepageConfig(storeId, base, layout);
      const write = () => commitEditorLayout(persisted, layout, kind, user?.uid);
      const updated = deltaEnabled && user?.uid
        ? await protectedSave(user.uid, {storeId,layout,kind}, write) : await write();
      if (version.current !== base) return false;
      version.current = updated;
      setConfig(updated);
      if (requested !== currentEdit.current) return false;
      if (kind === 'publish') {
        // The persisted root always holds Home. Keep the active custom page on the canvas.
        const activePage = layout.websiteConfig?.pages.custom?.find(page=>page.id===editingPageId);
        actions.setLayout(activePage ? {...layout, sections:activePage.layout.sections} : layout);
      }
      actions.markSaved();
      return true;
    });
    pending.current = job.then(() => {}, () => {});
    return job;
  };

  const syncBrandToBusinessProfileCloud = async () => {
    const siteSettings = buildDraftLayout().websiteConfig?.siteSettings;
    if (!siteSettings || !user?.uid) return;
    const profile = {
      ...readCachedBusinessProfile(),
      ...businessProfilePatchFromSiteSettings(siteSettings),
    };
    patchCachedBusinessProfile(profile);
    await syncUserSettings(user.uid, { data: { businessProfile: profile } });
  };

  const handleSave = async () => {
    try {
      if (!await commit(buildDraftLayout(), 'draft')) return;
      try {
        await syncBrandToBusinessProfileCloud();
      } catch {
        /* non-blocking */
      }
      showToast('Draft saved', 'success');
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to save';
      actions.setError(msg);
      showToast(msg, 'error');
    }
  };

  const handlePublish = async () => {
    try {
      setIsPublishing(true);
      if (!await commit(draftLayoutForCompare, 'publish')) return;
      try {
        await syncBrandToBusinessProfileCloud();
      } catch {
        /* non-blocking */
      }
      showToast('Site published — customers will see your latest changes', 'success');
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to publish';
      actions.setError(msg);
      showToast(msg, 'error');
    } finally {
      setIsPublishing(false);
    }
  };

  const handleViewLive = () => {
    if (!storeSlug) {
      showToast('Store link unavailable', 'warning');
      return;
    }
    window.open(buildStorefrontUrl(storeSlug), '_blank', 'noopener,noreferrer');
  };

  const draftLayoutForCompare = useMemo(
    () => {
      const layout = buildPublishComparableLayout(state.layout, editingPageId);
      if (!coverIds || !covers.ready || !layout.websiteConfig) return layout;
      const images = publishedCovers(covers.cloud, coverIds);
      if (!Object.keys(images).length && !layout.websiteConfig.categoryCovers) return layout;
      return {...layout, websiteConfig:{...layout.websiteConfig, categoryCovers:images}};
    },
    [state.layout, editingPageId, coverIds, covers.ready, covers.cloud]
  );

  const publishedLayoutForCompare = useMemo(
    () =>
      config?.publishedLayout
        ? buildPublishComparableLayout(config.publishedLayout, 'home')
        : null,
    [config?.publishedLayout]
  );

  // Errors alone must not schedule another write. A new edit or explicit save can retry.
  const lastAttempt = useRef('');
  useEffect(() => {
    if (!state.isDirty) lastAttempt.current = '';
    if (!state.isDirty || !configPersisted || isLoading || loadFailed || isPublishing) return;
    const key = JSON.stringify([storeId, draftLayoutForCompare]);
    if (key === lastAttempt.current) return;
    const timer = window.setTimeout(() => {
      lastAttempt.current = key;
      void commit(draftLayoutForCompare, 'auto').catch(error => {
        actions.setError(error.message);
        showToast(error.message, 'error');
      });
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [draftLayoutForCompare, storeId, state.isDirty, configPersisted, isLoading, loadFailed, isPublishing]);

  const hasUnpublishedChanges = useMemo(
    () => !homepageLayoutsEqual(draftLayoutForCompare, publishedLayoutForCompare),
    [draftLayoutForCompare, publishedLayoutForCompare]
  );

  const isLive = !!config?.publishedLayout && !!config?.publishedAt;

  const updateWebsiteConfig = (updates: Partial<WebsiteModeConfig>) => {
    const current = state.layout.websiteConfig || createDefaultWebsiteModeConfig();
    const nextPages = updates.pages
      ? {
          ...current.pages,
          ...updates.pages,
          ...(updates.pages.custom !== undefined ? { custom: updates.pages.custom } : {}),
        }
      : current.pages;
    const merged: WebsiteModeConfig = {
      ...current,
      ...updates,
      siteSettings: { ...current.siteSettings, ...(updates.siteSettings || {}) },
      templates: { ...current.templates, ...(updates.templates || {}) },
      pages: nextPages,
    };
    actions.updateWebsiteConfig(syncSiteThemeAcrossPages(merged));
  };

  useEffect(() => {
    const onBusinessProfileUpdated = (event: Event) => {
      const profile =
        (event as CustomEvent<BusinessProfile>).detail ?? readCachedBusinessProfile();
      const current = state.layout.websiteConfig;
      if (!current) return;
      const merged: WebsiteModeConfig = {
        ...current,
        siteSettings: {
          ...current.siteSettings,
          ...siteSettingsPatchFromBusinessProfile(profile),
        },
      };
      actions.updateWebsiteConfig(syncSiteThemeAcrossPages(merged));
    };
    window.addEventListener(BUSINESS_PROFILE_UPDATED_EVENT, onBusinessProfileUpdated);
    return () => window.removeEventListener(BUSINESS_PROFILE_UPDATED_EVENT, onBusinessProfileUpdated);
  }, [state.layout.websiteConfig, actions]);

  const handleUpdateTheme = (updates: Partial<ThemeSettings>) => {
    const current = state.layout.websiteConfig || createDefaultWebsiteModeConfig();
    const nextTheme = { ...getSiteTheme(current), ...updates };
    const snapshotted = snapshotCurrentPageIntoWebsiteConfig(
      current,
      { sections: state.layout.sections, theme: nextTheme },
      editingPageId
    );
    const synced = syncSiteThemeAcrossPages(snapshotted);
    actions.switchEditingPage({
      websiteConfig: synced,
      sections: (state.layout.sections || []) as typeof state.layout.sections,
      theme: nextTheme,
    });
  };

  const handleSelectEditingPage = (nextPageId: string) => {
    if (nextPageId === editingPageId) return;
    const currentWebsiteConfig = state.layout.websiteConfig || createDefaultWebsiteModeConfig();
    const withSnapshot = snapshotCurrentPageIntoWebsiteConfig(currentWebsiteConfig, state.layout, editingPageId);
    const nextPageLayout = getPageLayout(withSnapshot, nextPageId);
    const siteTheme = getSiteTheme(withSnapshot);
    actions.switchEditingPage({
      websiteConfig: withSnapshot,
      sections: (nextPageLayout.sections || []) as typeof state.layout.sections,
      theme: siteTheme,
    });
    actions.selectSection(null);
    setEditingPageId(nextPageId);
  };

  const handleAddPage = (request:PageRequest) => {
    const current = buildDraftLayout().websiteConfig;
    const theme = getSiteTheme(current);
    if(request.kind==='kit' && editingPageId==='home'){
      const config=syncSiteThemeAcrossPages(brandKit(current));
      actions.switchEditingPage({websiteConfig:config,theme,sections:config.pages.home.sections});
      showToast('Brand pages and links added to the draft','success');
      return;
    }
    if(request.kind==='essentials'){
      const config=syncSiteThemeAcrossPages(essentialsKit(current,request));
      actions.switchEditingPage({websiteConfig:config,theme,sections:getPageLayout(config,editingPageId).sections});
      showToast('Store pages ready in your draft. Review each page before publishing.','success');
      return;
    }
    const sections = pageBlocks(request,current);
    if(request.kind==='link'){
      const order=Math.max(-1,...state.layout.sections.map(s=>s.order ?? 0))+1;
      actions.switchEditingPage({websiteConfig:current,theme,
        sections:[...state.layout.sections,...sections.map(s=>({...s,order}))]});
      showToast('Page link added at the bottom', 'success');
      return;
    }
    const slug=uniquePath(request.slug || request.title,current);
    const id=uuid();
    const blocks=request.kind==='copy' ? structuredClone(state.layout.sections).map(s=>({...s,id:uuid()})) : sections;
    const page={id,slug,title:request.title,layout:{theme,sections:blocks}};
    const site:WebsiteModeConfig['siteSettings']=request.footer && !footerShowsLinkColumns(current.siteSettings.footerVariant || 'classic')
      ? {...current.siteSettings,footerVariant:'clean'} : current.siteSettings;
    const withLinks=request.footer && isStorePage(request.kind)
      ? linkStorePage(site,request.kind,page.title,slug,uuid) : site;
    const config=syncSiteThemeAcrossPages({...current,
      pages:{...current.pages,custom:[...(current.pages.custom || []),page]},
      siteSettings:{...placePage(withLinks,page.title,slug,request.header,request.footer),pageMenusOrganized:true},
    });
    actions.switchEditingPage({websiteConfig:config,theme,sections:blocks});
    actions.selectSection(null);
    setEditingPageId(id);
    setSidebarTab('pages');
  };

  const handleRemovePage = (pageId: string) => {
    const current = state.layout.websiteConfig || createDefaultWebsiteModeConfig();
    const page = (current.pages.custom || []).find((p) => p.id === pageId);
    if (!page || !window.confirm(`Remove “${page.title}” and its menu links? Check any buttons linking to /${page.slug} before publishing.`)) return;
    const withSnapshot = snapshotCurrentPageIntoWebsiteConfig(current, state.layout, editingPageId);
    const mergedConfig: WebsiteModeConfig = {
      ...withSnapshot,
      pages: {
        ...withSnapshot.pages,
        custom: (withSnapshot.pages.custom || []).filter((p) => p.id !== pageId),
      },
      siteSettings: placePage(withSnapshot.siteSettings,page.title,page.slug,false,false),
    };
    if (editingPageId === pageId) {
      const homeLayout = mergedConfig.pages.home;
      actions.switchEditingPage({
        websiteConfig: mergedConfig,
        sections: (homeLayout.sections || []) as typeof state.layout.sections,
        theme: homeLayout.theme || state.layout.theme,
      });
      actions.selectSection(null);
      setEditingPageId('home');
    } else {
      actions.updateWebsiteConfig(mergedConfig);
    }
  };

  const capturePreThemeSnapshot = () => {
    preThemeLayoutRef.current = JSON.parse(JSON.stringify(buildDraftLayout())) as HomepageLayout;
  };

  const resetEditorChromeAfterLayoutChange = () => {
    setEditingPageId('home');
    setSelectedFreeformElementId(null);
    setPreviewProduct(null);
    setPreviewCategory(null);
    setBlankStarted(false);
    setSidebarTab('insert');
  };

  const handleApplyTemplate = (templateId: WebsiteTemplateId) => {
    const tpl = getWebsiteTemplate(templateId);
    if (!tpl || tpl.comingSoon) return;
    const current = state.layout.websiteConfig || createDefaultWebsiteModeConfig();
    const withSnapshot = snapshotCurrentPageIntoWebsiteConfig(current, state.layout, editingPageId);
    const homeHasContent = (withSnapshot.pages.home.sections || []).length > 0;
    if (homeHasContent) {
      const ok = window.confirm(
        `Apply the "${tpl.name}" theme to your whole site? Your home page content will be replaced. Custom pages keep their sections but use the same colors, footer, and shop styling.`
      );
      if (!ok) return;
    }

    capturePreThemeSnapshot();

    const built = tpl.build();
    applyBuiltWebsiteConfig(
      built,
      withSnapshot,
      state.layout,
      editingPageId,
      actions,
      { activeTemplateId: templateId, toastMessage: `Applied ${tpl.name} theme across your site` },
      showToast
    );
    setBlankStarted(false);
    setEditingPageId('home');
    setSidebarTab('insert');
  };

  const handleCookThemeOpen = () => {
    setCookThemeOpen(true);
  };

  const handleCookThemeClose = useCallback(() => {
    setCookThemeOpen(false);
  }, []);

  const handleCookThemeComplete = useCallback(
    (built: WebsiteModeConfig) => {
      const current = state.layout.websiteConfig || createDefaultWebsiteModeConfig();
      const withSnapshot = snapshotCurrentPageIntoWebsiteConfig(current, state.layout, editingPageId);

      capturePreThemeSnapshot();

      applyBuiltWebsiteConfig(
        built,
        withSnapshot,
        state.layout,
        editingPageId,
        actions,
        { toastMessage: 'Your theme is ready — customize any block on the canvas' },
        showToast
      );
      setBlankStarted(false);
      setEditingPageId('home');
      setSidebarTab('insert');
      setCookThemeOpen(false);
    },
    [actions, editingPageId, showToast, state.layout]
  );

  const getRestoreOriginalMessage = useCallback(() => {
    const preTheme = preThemeLayoutRef.current;
    const baseline = baselineLayoutRef.current;
    const restoreCandidate = preTheme ?? baseline;
    return restoreCandidate
      ? 'Remove the current theme and restore your previous layout? Unsaved changes will be lost.'
      : 'Remove the current theme and restore the classic default store layout? Your home page content will be replaced.';
  }, []);

  const performRestoreOriginal = useCallback(() => {
    const currentDraft = buildDraftLayout();
    const preTheme = preThemeLayoutRef.current;
    const baseline = baselineLayoutRef.current;
    const restoreCandidate = preTheme ?? baseline;

    if (
      restoreCandidate &&
      layoutHasHomeContent(restoreCandidate) &&
      !homepageLayoutsEqual(restoreCandidate, currentDraft)
    ) {
      applyRestoredLayout(restoreCandidate, currentDraft, actions);
      resetEditorChromeAfterLayoutChange();
      showToast('Theme removed — restored your previous layout', 'success');
      return;
    }

    const tpl = getWebsiteTemplate('default-store');
    if (!tpl) return;
    const current = state.layout.websiteConfig || createDefaultWebsiteModeConfig();
    const withSnapshot = snapshotCurrentPageIntoWebsiteConfig(current, state.layout, editingPageId);
    applyBuiltWebsiteConfig(
      tpl.build(),
      withSnapshot,
      state.layout,
      editingPageId,
      actions,
      { activeTemplateId: 'default-store', toastMessage: 'Theme removed — restored classic store layout' },
      showToast
    );
    preThemeLayoutRef.current = null;
    resetEditorChromeAfterLayoutChange();
  }, [actions, editingPageId, showToast, state.layout]);

  const homeHasContent = (state.layout.sections || []).length > 0;

  const showThemeHub =
    editingPageId === 'home' &&
    sidebarTab === 'templates' &&
    !previewProduct &&
    !previewCategory &&
    !showPreview;

  const [blankStarted, setBlankStarted] = useState(false);

  useEffect(() => {
    if (
      !isLoading &&
      editingPageId === 'home' &&
      state.layout.sections.length === 0 &&
      !blankStarted
    ) {
      setSidebarTab('templates');
    }
  }, [isLoading, editingPageId, state.layout.sections.length, blankStarted]);

  const handleSidebarTabChange = useCallback((tab: SidebarTab) => {
    setSidebarTab(tab);
    if (tab === 'templates' || tab === 'pages') {
      actions.selectSection(null);
      setSelectedFreeformElementId(null);
      setPreviewProduct(null);
      setPreviewCategory(null);
    }
  }, [actions]);

  const handleStartBlank = () => {
    const current = state.layout.websiteConfig || createDefaultWebsiteModeConfig();
    const withSnapshot = snapshotCurrentPageIntoWebsiteConfig(current, state.layout, editingPageId);
    const blankConfig = createEmptyHomepageLayout().websiteConfig!;

    applyBuiltWebsiteConfig(
      blankConfig,
      withSnapshot,
      state.layout,
      editingPageId,
      actions
    );
    setBlankStarted(true);
    setEditingPageId('home');
    setSelectedFreeformElementId(null);
    setPreviewProduct(null);
    setPreviewCategory(null);
    setSidebarTab('insert');
  };

  const handleSelectSection = (id: string | null) => {
    actions.selectSection(id);
    setSelectedFreeformElementId(null);
    setPreviewProduct(null);
    setPreviewCategory(null);
  };

  const handleAddSiteAnnouncement = useCallback(() => {
    const websiteConfig = state.layout.websiteConfig || createDefaultWebsiteModeConfig();
    const siteSettings = websiteConfig.siteSettings;
    const defaultMessage =
      siteSettings.announcementText?.trim() ||
      getActiveSiteAnnouncementMessages(siteSettings)[0] ||
      'Free shipping on orders above your store minimum';
    const slots = normalizeSiteAnnouncementSlots(siteSettings);
    if (!slots[0]?.trim()) {
      slots[0] = defaultMessage;
    }
    updateWebsiteConfig({
      siteSettings: {
        ...siteSettings,
        showAnnouncement: true,
        announcementMessages: slots,
        announcementText: slots.map((message) => message.trim()).filter(Boolean)[0] || defaultMessage,
        announcementRotation: siteSettings.announcementRotation || 'fade',
        announcementRotationInterval: siteSettings.announcementRotationInterval || 5,
        announcementBg: siteSettings.announcementBg || state.layout.theme?.primaryColor || '#111827',
        announcementTextColor: siteSettings.announcementTextColor || '#ffffff',
      },
    });
    actions.selectSection(SITE_ANNOUNCEMENT_SELECTION_ID);
    setSelectedFreeformElementId(null);
    setPreviewProduct(null);
    setPreviewCategory(null);
  }, [actions, state.layout.websiteConfig, state.layout.theme?.primaryColor, updateWebsiteConfig]);

  const handleOverlaySelectSection = useCallback((id: string | null) => {
    // Keep product preview open while selecting header/footer/announcement in overlay.
    actions.selectSection(id);
    setSelectedFreeformElementId(null);
  }, [actions]);

  const handleProductPreview = useCallback((product: ProductWithCatalogueData) => {
    setPreviewProduct(product);
    actions.selectSection(null);
    setSelectedFreeformElementId(null);
  }, [actions]);

  const handleCategoryPreview = useCallback((category: BuilderPreviewCategory) => {
    setPreviewCategory(category);
    setPreviewProduct(null);
    actions.selectSection(null);
    setSelectedFreeformElementId(null);
  }, [actions]);

  const handleOpenShopCatalog = useCallback(() => {
    handleCategoryPreview({ id: 'all', label: 'All products' });
  }, [handleCategoryPreview]);

  const previewCatalogue = useMemo(() => {
    if (!catalogues?.length) return null;
    if (catalogueId) {
      return catalogues.find((c) => c.id === catalogueId) ?? catalogues[0];
    }
    return catalogues[0];
  }, [catalogues, catalogueId]);

  const currencySymbol = useMemo(
    () => getSymbolForCurrencyCode(currencyCode || 'INR'),
    [currencyCode]
  );

  const addFreeformElement = useCallback(
    (elementType: FreeformElementType) => {
      const selected = state.layout.sections.find((s) => s.id === state.selectedSectionId);
      if (selected?.type === 'freeform') {
        const section = selected as FreeformSection & { id: string };
        const elements = section.content.elements || [];
        const maxZ = elements.reduce((m, el) => Math.max(m, el.layout.zIndex ?? 0), 0);
        const el = createFreeformElement(elementType, maxZ + 1);
        actions.updateSection(selected.id, {
          content: { elements: [...elements, el] },
        } as Partial<FreeformSection>);
        setSelectedFreeformElementId(el.id);
        return;
      }
      actions.addFreeformElement(elementType);
      showToast('Design canvas added — drag layers to position them', 'success');
    },
    [state.layout.sections, state.selectedSectionId, actions, showToast]
  );

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const isMeta = event.ctrlKey || event.metaKey;
      if (!isMeta || event.key.toLowerCase() !== 'z') return;
      event.preventDefault();
      if (event.shiftKey) actions.redo();
      else actions.undo();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [actions]);

  const editingPageLabel =
    editingPageId === 'home'
      ? 'Home'
      : state.layout.websiteConfig?.pages.custom?.find((p) => p.id === editingPageId)?.title || 'Page';
  const viewportClassName = `viewport-${viewport}`;

  const [verified, setVerified] = useState('');
  const ownerKey = user?.uid && user.uid === sellerUserId && isBrandStore(storeId)
    ? storeId + '/' + user.uid : '';
  useEffect(() => {
    setVerified('');
    if (!ownerKey) return;
    let active = true;
    canEditBlush(storeId).then(ok => {
      if (active && ok) setVerified(ownerKey);
    }).catch(() => {});
    return () => { active = false; };
  }, [ownerKey, storeId, attempt]);
  const eligible = !!ownerKey && verified === ownerKey;
  const brand = eligible ? state.layout.websiteConfig?.urbanKid : undefined;

  useEffect(() => {
    if (!brand?.products) setShopOpen(false);
  }, [brand?.products, storeId]);

  if (!responsiveState.canEdit) {
    return <BuilderMobileGate onClose={onClose} />;
  }

  if (isLoading) {
    return (
      <div className="builder-loading">
        <div className="loading-spinner" />
        <p>Loading editor...</p>
      </div>
    );
  }

  if (loadFailed) {
    return (
      <div className="builder-loading" role="alert">
        <p>Couldn’t load your homepage. Your saved layout hasn’t been changed.</p>
        <button type="button" onClick={() => setAttempt(n => n + 1)}>Try again</button>
        {onClose && <button type="button" onClick={onClose}>Close editor</button>}
      </div>
    );
  }

  const cataloguePreview = !previewProduct && !previewCategory ? null : <>
  {previewProduct ? (
    <BuilderProductPageOverlay
      product={previewProduct}
      template={
        state.layout.websiteConfig?.templates.product ||
        createDefaultWebsiteModeConfig().templates.product
      }
      theme={state.layout.theme}
      siteSettings={state.layout.websiteConfig?.siteSettings}
      currencySymbol={currencySymbol}
      catalogue={previewCatalogue}
      viewport={viewport}
      selectedSectionId={state.selectedSectionId}
      onSelectSection={handleOverlaySelectSection}
      onClose={() => setPreviewProduct(null)}
      onProductPreview={handleProductPreview}
      onCategoryPreview={handleCategoryPreview}
    />
  ) : null}
  {previewCategory ? (
   <div style={{display:previewProduct?"none":"contents"}}>
    <BuilderCategoryPageOverlay
      category={previewCategory}
      layout={state.layout}
      theme={state.layout.theme}
      siteSettings={state.layout.websiteConfig?.siteSettings}
      viewport={viewport}
      selectedSectionId={state.selectedSectionId}
      onSelectSection={handleOverlaySelectSection}
      onClose={() => setPreviewCategory(null)}
      onProductPreview={handleProductPreview}
      onCategoryPreview={handleCategoryPreview}
    />
   </div>
  ) : null}</>;

  return (
    <CoverContext.Provider value={covers.covers}>
    <BuilderMediaProvider storeId={storeId} layout={state.layout}>
    <BuilderCatalogueProvider onCoverIds={setCoverIds}
      storefrontPreview={!brand}
      storeId={storeId}
      storeSlug={storeSlug}
      sellerUserId={sellerUserId}
      catalogues={catalogues}
      catalogueId={catalogueId}
      currencyCode={currencyCode}
      storeWhatsapp={storeWhatsapp}
    >
    <div className="homepage-builder sites-editor">
      {isOfflineBuilderMode() && (
        <div className="builder-offline-banner" role="status">
          {USE_LOCAL_HOMEPAGE_STORE
            ? 'Drafts save on this device — Publish pushes the live site to Supabase so your subdomain stays in sync.'
            : 'Offline mode — some cloud features may be unavailable until Supabase is healthy.'}
        </div>
      )}
      <BuilderToolbar
        isDirty={state.isDirty}
        isSaving={state.isDirty && !isPublishing}
        isPublishing={isPublishing}
        error={state.error}
        pageLabel={brand ? 'urbanKID' : editingPageLabel}
        viewport={viewport}
        publishedAt={config?.publishedAt}
        hasUnpublishedChanges={hasUnpublishedChanges}
        isLive={isLive}
        canViewLive={!!storeSlug}
        onViewportChange={setViewport}
        onSave={() => void handleSave()}
        onPublish={() => void handlePublish()}
        onViewLive={handleViewLive}
        onPreview={() => {
          if (brand) setShopOpen(false);
          setShowPreview(!showPreview);
        }}
        showPreview={showPreview}
        canUndo={state.history.length > 0}
        canRedo={state.future.length > 0}
        onUndo={actions.undo}
        onRedo={actions.redo}
        onClose={onClose}
      />

      {hasUnpublishedChanges && isLive && (
        <div className="publish-banner" role="status">
          You have unpublished draft changes. Save draft or Publish to update the live storefront.
        </div>
      )}

      {brand ? (
        <BrandEditor layout={buildDraftLayout()} key={storeId} storeId={storeId} preview={showPreview}
          viewport={viewport} publishing={isPublishing}
          onProductsChange={products => updateWebsiteConfig({urbanKid:{...brand,products}})}
          onExitTheme={()=>{
            setShopOpen(false);
            setPreviewProduct(null); setPreviewCategory(null);
            updateWebsiteConfig({urbanKid:undefined});
            handleSidebarTabChange('templates');
          }}
          storeSlug={storeSlug} shopOpen={brand.products && shopOpen}
          onCloseShop={() => setShopOpen(false)}
          onShop={brand.products ? () => setShopOpen(true) : undefined} edits={brand.edits || {}}
          width={viewport === 'mobile' ? '390px' : viewport === 'tablet' ? '768px' : '100%'}
          onChange={edits => updateWebsiteConfig({ urbanKid: { ...brand, edits } })} />
      ) : showPreview ? (
        <div className={`sites-editor-body ${viewportClassName}`}>
          <main className={`sites-canvas-area ${viewportClassName}`}>
            <div style={{width:'100%',display:cataloguePreview?'none':'contents'}}>
              <PreviewPane layout={buildDraftLayout()} initialPage={editingPageId}
                onProductPreview={handleProductPreview} onShop={category=>handleCategoryPreview(category||{id:'all',label:'All products'})} />
            </div>
            {cataloguePreview}
          </main>
        </div>
      ) : (
        <BuilderDndProvider
          sections={state.layout.sections}
          onInsertSectionAt={actions.insertSectionAt}
          onInsertPresetAt={actions.insertPresetAt}
          onReorderSections={actions.reorderSections}
        >
          <div className={`sites-editor-body ${viewportClassName}${showThemeHub ? ' sites-editor-body--theme-hub' : ''}`}>
            <main className={`sites-canvas-area ${viewportClassName}${showThemeHub ? ' sites-canvas-area--theme-hub' : ''}`}>
              {cataloguePreview || (
                <div className={`sites-page-frame viewport-${viewport}${showThemeHub ? ' sites-page-frame--theme-hub' : ''}`}>
                  <GridCanvas
                    layout={state.layout}
                    theme={state.layout.theme}
                    storeId={storeId}
                    store={store}
                    editingPageId={editingPageId}
                    selectedSectionId={state.selectedSectionId}
                    selectedFreeformElementId={selectedFreeformElementId}
                    onSelectFreeformElement={setSelectedFreeformElementId}
                    onAddFreeformLayer={addFreeformElement}
                    onSelectSection={handleSelectSection}
                    onRemoveSection={actions.removeSection}
                    onDuplicateSection={actions.duplicateSection}
                    onUpdateSectionPosition={actions.updateSectionPosition}
                    onUpdateSectionLayout={actions.updateSectionLayout}
                    onUpdateSection={actions.updateSection}
                    onReorderSections={actions.reorderSections}
                    onApplyTemplate={editingPageId === 'home' ? handleApplyTemplate : undefined}
                    onStartBlank={handleStartBlank}
                    onBlush={eligible && editingPageId === 'home' && !isPublishing
                      ? () => updateWebsiteConfig({ urbanKid: { products: false } })
                      : undefined}
                    onCookTheme={editingPageId === 'home' ? handleCookThemeOpen : undefined}
                    themeHubMode={showThemeHub}
                    blankStarted={blankStarted}
                    onProductPreview={handleProductPreview}
                    onCategoryPreview={handleCategoryPreview}
                  />
                </div>
              )}
            </main>

            <BuilderSidebar
              activeTab={sidebarTab}
              onTabChange={handleSidebarTabChange}
              themeHubMode={showThemeHub}
              previewProduct={previewProduct}
              previewCategory={previewProduct?null:previewCategory}
              onCloseProductPreview={() => setPreviewProduct(null)}
              onCloseCategoryPreview={() => setPreviewCategory(null)}
              onOpenShopCatalog={handleOpenShopCatalog}
              selectedSectionId={state.selectedSectionId}
              selectedFreeformElementId={selectedFreeformElementId}
              onSelectFreeformElement={setSelectedFreeformElementId}
              sections={state.layout.sections}
              theme={state.layout.theme}
              websiteConfig={state.layout.websiteConfig || createDefaultWebsiteModeConfig()}
              editingPageId={editingPageId}
              storeId={storeId}
              storeSlug={storeSlug}
              onAddSection={actions.addSection}
              onAddFreeformElement={addFreeformElement}
              onAddPreset={actions.addBlockPreset}
              onUpdateSection={actions.updateSection}
              onUpdateTheme={handleUpdateTheme}
              onUpdateWebsiteConfig={updateWebsiteConfig}
              onSelectEditingPage={handleSelectEditingPage}
              onAddPage={handleAddPage}
              onRemovePage={handleRemovePage}
              onClearSectionSelection={() => actions.selectSection(null)}
              onAddSiteAnnouncement={handleAddSiteAnnouncement}
              onApplyTemplate={handleApplyTemplate}
              onCookTheme={handleCookThemeOpen}
              onStartBlank={editingPageId === 'home' ? handleStartBlank : undefined}
              onRestoreOriginal={editingPageId === 'home' ? performRestoreOriginal : undefined}
              restoreOriginalMessage={getRestoreOriginalMessage()}
            />
          </div>
        </BuilderDndProvider>
      )}

      <CookThemeWizard
        open={cookThemeOpen}
        storeName={store?.sellerBusinessName || state.layout.websiteConfig?.siteSettings?.websiteName}
        confirmReplace={homeHasContent}
        onClose={handleCookThemeClose}
        onComplete={handleCookThemeComplete}
      />
    </div>
    </BuilderCatalogueProvider>
    </BuilderMediaProvider>
    </CoverContext.Provider>
  );
}

function getPageLayout(websiteConfig: WebsiteModeConfig, pageId: string) {
  if (pageId === 'home') return websiteConfig.pages.home;
  return websiteConfig.pages.custom?.find((page) => page.id === pageId)?.layout || websiteConfig.pages.home;
}

function snapshotCurrentPageIntoWebsiteConfig(
  websiteConfig: WebsiteModeConfig,
  layout: { sections?: unknown[]; theme?: WebsiteModeConfig['pages']['home']['theme'] },
  editingPageId: string
): WebsiteModeConfig {
  const siteTheme = layout.theme || getSiteTheme(websiteConfig);

  if (editingPageId === 'home') {
    return syncSiteThemeAcrossPages({
      ...websiteConfig,
      pages: {
        ...websiteConfig.pages,
        home: {
          ...websiteConfig.pages.home,
          sections: (layout.sections || []) as WebsiteModeConfig['pages']['home']['sections'],
          theme: siteTheme,
        },
      },
    });
  }

  return syncSiteThemeAcrossPages({
    ...websiteConfig,
    pages: {
      ...websiteConfig.pages,
      custom: (websiteConfig.pages.custom || []).map((page) =>
        page.id === editingPageId
          ? {
              ...page,
              layout: {
                ...page.layout,
                sections: (layout.sections || []) as typeof page.layout.sections,
                theme: { ...siteTheme },
              },
            }
          : page
      ),
    },
  });
}

type BuilderActions = ReturnType<typeof useHomepageBuilder>['actions'];

function layoutHasHomeContent(layout: HomepageLayout): boolean {
  const sectionCount =
    layout.sections?.length ||
    layout.websiteConfig?.pages?.home?.sections?.length ||
    0;
  return sectionCount > 0;
}

function applyRestoredLayout(
  snapshot: HomepageLayout,
  sellerSnapshot: HomepageLayout,
  actions: BuilderActions
) {
  const normalized = normalizeHomepageLayoutForWebsiteMode(snapshot);
  const sellerConfig = sellerSnapshot.websiteConfig || createDefaultWebsiteModeConfig();
  const baseWebsiteConfig = organizePageMenus(normalized.websiteConfig || createDefaultWebsiteModeConfig());
  const websiteConfig: WebsiteModeConfig = {
    ...baseWebsiteConfig,
    siteSettings: mergeThemeSiteSettingsWithSeller(
      baseWebsiteConfig.siteSettings,
      sellerConfig.siteSettings
    ),
    seo: mergeThemeSeoWithSeller(baseWebsiteConfig.seo, sellerConfig.seo),
  };
  const homeSections = (websiteConfig.pages.home.sections ||
    normalized.sections ||
    []) as HomepageLayout['sections'];
  const homeTheme = websiteConfig.pages.home.theme || normalized.theme;

  actions.setLayout({
    ...normalized,
    websiteConfig,
    sections: homeSections,
    theme: homeTheme,
  });
  actions.selectSection(null);
}

function applyBuiltWebsiteConfig(
  built: WebsiteModeConfig,
  withSnapshot: WebsiteModeConfig,
  layout: HomepageLayout,
  _editingPageId: string,
  actions: BuilderActions,
  options?: { activeTemplateId?: WebsiteTemplateId; toastMessage?: string },
  showToast?: (msg: string, type: 'success' | 'error' | 'warning') => void
) {
  const siteTheme = built.pages.home.theme;
  const customPagesSource = built.pages.custom?.length ? built.pages.custom : withSnapshot.pages.custom || [];
  const customPages = customPagesSource.map((page) => ({
    ...page,
    layout: {
      ...page.layout,
      theme: siteTheme ? { ...siteTheme } : page.layout.theme,
    },
  }));
  const cookedWithPages = (built.pages.custom?.length ?? 0) > 0;
  const sellerSiteSettings = withSnapshot.siteSettings;
  const mergedSiteSettings = mergeThemeSiteSettingsWithSeller(built.siteSettings, sellerSiteSettings);
  // Page existence does not imply header placement. Keep both seller menus when reusing pages.
  const preserveMenus=!cookedWithPages && customPages.length>0;
  const footerVariant=built.siteSettings.footerVariant || 'classic';
  const mergedConfig: WebsiteModeConfig = {
    ...built,
    ...(options?.activeTemplateId ? { activeTemplateId: options.activeTemplateId } : {}),
    seo: mergeThemeSeoWithSeller(built.seo, withSnapshot.seo),
    siteSettings: {
      ...mergedSiteSettings,
      ...(cookedWithPages
        ? {
            navItems: built.siteSettings.navItems,
            footerColumns: built.siteSettings.footerColumns,
          }
        : {
            navItems: preserveMenus ? sellerSiteSettings.navItems : sellerSiteSettings.navItems?.length ?
              sellerSiteSettings.navItems : built.siteSettings.navItems,
            pageMenusOrganized:sellerSiteSettings.pageMenusOrganized,
            headerShowCart:sellerSiteSettings.headerShowCart ?? built.siteSettings.headerShowCart,
            ...(preserveMenus && sellerSiteSettings.footerColumns?.length ? {
              footerColumns:sellerSiteSettings.footerColumns,
              footerVariant:footerShowsLinkColumns(footerVariant) ? footerVariant : 'clean' as const,
            } : {}),
          }),
    },
    pages: {
      home: built.pages.home,
      custom: customPages,
    },
  };

  actions.switchEditingPage({
    websiteConfig: mergedConfig,
    sections: (built.pages.home.sections || []) as HomepageLayout['sections'],
    theme: built.pages.home.theme || layout.theme,
  });
  actions.selectSection(null);
  if (options?.toastMessage && showToast) {
    showToast(options.toastMessage, 'success');
  }
}
