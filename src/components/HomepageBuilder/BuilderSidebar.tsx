import ShopDesigner from './ShopDesigner';
import React from 'react';
import SidebarFrame from './SidebarFrame';
import ComponentPalette from './ComponentPalette';
import PagesPanel from './PagesPanel';
import ThemePanel from './ThemePanel';
import SiteSettingsPanel from './SiteSettingsPanel';
import SectionQuickPanel from './SectionQuickPanel';
import FooterQuickPanel from './FooterQuickPanel';
import HeaderQuickPanel from './HeaderQuickPanel';
import AnnouncementQuickPanel from './AnnouncementQuickPanel';
import TemplateGallery from './TemplateGallery';
import MediaLibraryPanel from './media/MediaLibraryPanel';
import { SIDEBAR_TAB_META } from './builderSidebarIcons';
import {
  SITE_ANNOUNCEMENT_SELECTION_ID,
  SITE_FOOTER_SELECTION_ID,
  SITE_HEADER_SELECTION_ID,
} from '../../config/homepageBuilderConfig';
import type { WebsiteTemplateId } from '../../config/websiteTemplates';
import type { ProductWithCatalogueData } from '../../config/catalogueProductUtils';
import type {
  FreeformElementType,
  HomepageSection,
  HomepageSectionType,
  ThemeSettings,
  WebsiteModeConfig,
} from '../../types/homepage';
import ProductTemplateQuickPanel from './ProductTemplateQuickPanel';
import CollectionTemplateQuickPanel from './CollectionTemplateQuickPanel';
import { BlockPresetId } from '../../config/blockPresets';


export type SidebarTab = 'insert' | 'templates' | 'pages' | 'theme' | 'site' | 'photos';

interface BuilderSidebarProps {
  activeTab: SidebarTab;
  onTabChange: (tab: SidebarTab) => void;
  selectedSectionId: string | null;
  sections: (HomepageSection & { id: string })[];
  theme: ThemeSettings;
  websiteConfig: WebsiteModeConfig;
  editingPageId: string;
  storeId: string;
  storeSlug?: string;
  onAddSection: (type: HomepageSectionType, variant?:boolean) => void;
  onAddFreeformElement?: (type: FreeformElementType) => void;
  selectedFreeformElementId?: string | null;
  onSelectFreeformElement?: (id: string | null) => void;
  onAddPreset: (presetId: BlockPresetId) => void;
  onUpdateSection: (id: string, updates: Partial<HomepageSection>) => void;
  onUpdateTheme: (updates: Partial<ThemeSettings>) => void;
  onUpdateWebsiteConfig: (updates: Partial<WebsiteModeConfig>) => void;
  onSelectEditingPage: (pageId: string) => void;
  onAddPage: (request:import('./pageStudio').PageRequest) => void;
  onRemovePage: (pageId: string) => void;
  onClearSectionSelection: () => void;
  onAddSiteAnnouncement?: () => void;
  onApplyTemplate?: (id: WebsiteTemplateId) => void;
  onCookTheme?: () => void;
  onStartBlank?: () => void;
  onRestoreOriginal?: () => void;
  restoreOriginalMessage?: string;
  themeHubMode?: boolean;
  previewProduct?: ProductWithCatalogueData | null;
  onCloseProductPreview?: () => void;
  previewCategory?: { id: string; label: string } | null;
  onCloseCategoryPreview?: () => void;
  onOpenShopCatalog?: () => void;
}

const TAB_ORDER: SidebarTab[] = ['insert', 'templates', 'pages', 'photos', 'theme', 'site'];

export default function BuilderSidebar({
  activeTab,
  onTabChange,
  selectedSectionId,
  sections,
  theme,
  websiteConfig,
  editingPageId,
  storeId,
  storeSlug,
  onAddSection,
  onAddFreeformElement,
  selectedFreeformElementId = null,
  onSelectFreeformElement,
  onAddPreset,
  onUpdateSection,
  onUpdateTheme,
  onUpdateWebsiteConfig,
  onSelectEditingPage,
  onAddPage,
  onRemovePage,
  onClearSectionSelection,
  onAddSiteAnnouncement,
  onApplyTemplate,
  onCookTheme,
  onStartBlank,
  onRestoreOriginal,
  restoreOriginalMessage = 'Remove the current theme and restore your previous layout? Unsaved changes will be lost.',
  themeHubMode = false,
  previewProduct = null,
  onCloseProductPreview,
  previewCategory = null,
  onCloseCategoryPreview,
  onOpenShopCatalog,
}: BuilderSidebarProps) {

  const selectedSection = sections.find((s) => s.id === selectedSectionId);
  const isSiteFooterSelected = selectedSectionId === SITE_FOOTER_SELECTION_ID;
  const isSiteAnnouncementSelected = selectedSectionId === SITE_ANNOUNCEMENT_SELECTION_ID;
  const isSiteHeaderSelected = selectedSectionId === SITE_HEADER_SELECTION_ID;

  return (
    <SidebarFrame activeTab={activeTab} tabs={TAB_ORDER} meta={SIDEBAR_TAB_META}
      onTabChange={onTabChange} themeHubMode={themeHubMode}
      onRestoreOriginal={onRestoreOriginal} restoreOriginalMessage={restoreOriginalMessage}
      showHeading={!previewProduct && !previewCategory && !selectedSection && !isSiteFooterSelected && !isSiteAnnouncementSelected && !isSiteHeaderSelected}>
        {previewProduct &&
        !previewCategory &&
        !isSiteFooterSelected &&
        !isSiteHeaderSelected &&
        !isSiteAnnouncementSelected &&
        onCloseProductPreview ? (
          <ProductTemplateQuickPanel
            productName={previewProduct.name}
            websiteConfig={websiteConfig}
            onUpdateWebsiteConfig={onUpdateWebsiteConfig}
            onBack={onCloseProductPreview}
          />
        ) : previewCategory &&
          !previewProduct &&
          !isSiteFooterSelected &&
          !isSiteHeaderSelected &&
          !isSiteAnnouncementSelected &&
          onCloseCategoryPreview ? (
          <CollectionTemplateQuickPanel designer={<ShopDesigner theme={theme} update={onUpdateTheme}/>} premium={!!theme.studio?.shop}
            categoryLabel={previewCategory.label}
            websiteConfig={websiteConfig}
            onUpdateWebsiteConfig={onUpdateWebsiteConfig}
            onBack={onCloseCategoryPreview}
          />
        ) : selectedSection ? (
          <SectionQuickPanel
            section={selectedSection}
            storeId={storeId}
            websiteConfig={websiteConfig}
            selectedFreeformElementId={selectedFreeformElementId}
            onSelectFreeformElement={onSelectFreeformElement}
            onUpdateWebsiteConfig={onUpdateWebsiteConfig}
            onUpdate={(updates) => onUpdateSection(selectedSection.id, updates)}
            onBack={onClearSectionSelection}
          />
        ) : isSiteHeaderSelected ? (
          <HeaderQuickPanel
            websiteConfig={websiteConfig}
            storeId={storeId}
            onUpdateWebsiteConfig={onUpdateWebsiteConfig}
            onBack={onClearSectionSelection}
          />
        ) : isSiteAnnouncementSelected ? (
          <AnnouncementQuickPanel
            websiteConfig={websiteConfig}
            onUpdateWebsiteConfig={onUpdateWebsiteConfig}
            onBack={onClearSectionSelection}
          />
        ) : isSiteFooterSelected ? (
          <FooterQuickPanel
            websiteConfig={websiteConfig}
            onUpdateWebsiteConfig={onUpdateWebsiteConfig}
            onBack={onClearSectionSelection}
          />
        ) : (
          <>
            {activeTab === 'insert' && (
              <ComponentPalette
                onAddSection={onAddSection}
                onAddFreeformElement={onAddFreeformElement}
                onAddPreset={onAddPreset}
                siteAnnouncementEnabled={!!websiteConfig.siteSettings.showAnnouncement}
                onAddSiteAnnouncement={onAddSiteAnnouncement}
              />
            )}
            {activeTab === 'templates' && onApplyTemplate && (
              <TemplateGallery
                variant="compact"
                onApply={onApplyTemplate}
                onCookTheme={onCookTheme}
                onStartBlank={onStartBlank}
              />
            )}
            {activeTab === 'pages' && (
              <PagesPanel
                websiteConfig={websiteConfig}
                editingPageId={editingPageId}
                previewCategoryId={previewCategory?.id ?? null}
                onUpdateWebsiteConfig={onUpdateWebsiteConfig}
                onSelectEditingPage={onSelectEditingPage}
                onAddPage={onAddPage}
                onRemovePage={onRemovePage}
                onOpenShopCatalog={onOpenShopCatalog}
              />
            )}
            {activeTab === 'photos' && <MediaLibraryPanel storeId={storeId} />}
            {activeTab === 'theme' && (
              <><ShopDesigner theme={theme} update={onUpdateTheme} openShop={onOpenShopCatalog}/><ThemePanel theme={theme} onUpdateTheme={onUpdateTheme} /></>
            )}
            {activeTab === 'site' && (
              <SiteSettingsPanel
                websiteConfig={websiteConfig}
                storeId={storeId}
                storeSlug={storeSlug}
                onUpdateWebsiteConfig={onUpdateWebsiteConfig}
              />
            )}
          </>
        )}
    </SidebarFrame>
  );
}

