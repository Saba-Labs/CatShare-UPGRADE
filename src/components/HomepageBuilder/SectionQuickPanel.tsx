import {BlockStudio} from './StudioControls';
import VariantEditor from '../../variants/VariantEditor';
import { HomepageSection, WebsiteModeConfig } from '../../types/homepage';
import { SECTION_TYPE_LABELS } from '../../config/homepageBuilderConfig';
import TextSectionEditor from './editors/TextSectionEditor';
import CarouselSectionEditor from './editors/CarouselSectionEditor';
import GenericSectionEditor from './editors/GenericSectionEditor';
import FaqSectionEditor from './editors/FaqSectionEditor';
import EmbedSectionEditor from './editors/EmbedSectionEditor';
import DividerSectionEditor from './editors/DividerSectionEditor';
import FeaturedProductsEditor from './editors/FeaturedProductsEditor';
import CategoryShowcaseEditor from './editors/CategoryShowcaseEditor';
import ProductGridEditor from './editors/ProductGridEditor';
import FullProductListEditor from './editors/FullProductListEditor';
import TestimonialsSectionEditor from './editors/TestimonialsSectionEditor';
import ContentGridSectionEditor from './editors/ContentGridSectionEditor';
import FreeformSectionEditor from './editors/FreeformSectionEditor';
import type { FreeformSection } from '../../types/homepage';
import FooterSettingsEditor from './FooterSettingsEditor';
import SectionStyleControls, { sectionHasStyleControls } from './SectionStyleControls';
import ButtonStyleControls from './editors/ButtonStyleControls';
import { sectionHasButtonStyleControls, type BuilderButtonStyleSettings } from '../../utils/buttonStyleUtils';
import SidebarSection from './SidebarSection';
import SidebarDropdownField from './SidebarDropdownField';
import { FiArrowLeft, FiDroplet, FiSliders, SECTION_ICONS } from './builderSidebarIcons';

const CATALOGUE_SECTION_TYPES = ['featured-products', 'category-showcase', 'product-grid', 'full-product-list'];
const DEDICATED_EDITOR_TYPES = [
  'text',
  'carousel',
  'faq',
  'embed',
  'divider',
  'testimonials',
  'content-grid',
  'freeform',
  ...CATALOGUE_SECTION_TYPES,
];

interface SectionQuickPanelProps {
  section: HomepageSection & { id: string };
  storeId: string;
  websiteConfig?: WebsiteModeConfig;
  selectedFreeformElementId?: string | null;
  onSelectFreeformElement?: (id: string | null) => void;
  onUpdateWebsiteConfig?: (updates: Partial<WebsiteModeConfig>) => void;
  onUpdate: (updates: Partial<HomepageSection>) => void;
  onBack: () => void;
}

export default function SectionQuickPanel({
  section,
  storeId,
  websiteConfig,
  selectedFreeformElementId = null,
  onSelectFreeformElement,
  onUpdateWebsiteConfig,
  onUpdate,
  onBack,
}: SectionQuickPanelProps) {
  const SectionIcon = SECTION_ICONS[section.type];
  const sectionTitle = section.type==='category-showcase'&&section.content.variantShowcase?'Shop by Variant':SECTION_TYPE_LABELS[section.type] || 'Section';
  const bannerClickableArea = section.type === 'banner' ? section.settings.clickableArea || 'button' : 'button';
  const showButtonStyles = section.type !== 'banner' || bannerClickableArea === 'button';

  return (
    <div className="sidebar-panel">
      <div className="sidebar-panel-toolbar">
        <button type="button" className="btn-icon-action sidebar-back-btn" onClick={onBack} title="Back" aria-label="Back">
          <FiArrowLeft aria-hidden />
        </button>
        <div className="sidebar-panel-toolbar__head">
          {SectionIcon ? <SectionIcon className="sidebar-panel-toolbar__icon" aria-hidden /> : null}
          <h3 className="sidebar-panel-toolbar__title">{sectionTitle}</h3>
        </div>
      </div>

      {section.type === 'banner' && (
        <SidebarSection title="Click behavior" description="Choose what customers can click">
          <div className="sidebar-field">
            <label className="panel-label">Clickable area</label>
            <SidebarDropdownField
              ariaLabel="Banner clickable area"
              value={bannerClickableArea}
              options={[
                { value: 'button', label: 'Button' },
                { value: 'banner', label: 'Entire banner' },
              ]}
              onChange={(clickableArea) =>
                onUpdate({
                  settings: { ...section.settings, clickableArea },
                } as Partial<HomepageSection>)}
            />
          </div>
        </SidebarSection>
      )}

      {section.type!=="footer" && section.type!=="freeform" && <BlockStudio section={section} update={onUpdate}/>}
      {section.type !== 'footer' && section.type !== 'freeform' && sectionHasStyleControls(section.type) && (
        <SidebarSection title="Style" icon={<FiDroplet />} description="Spacing, colors & layout">
          <SectionStyleControls section={section} onUpdate={onUpdate} />
        </SidebarSection>
      )}

      {sectionHasButtonStyleControls(section.type) && showButtonStyles && (
        <SidebarSection title="Button" icon={<FiSliders />} description="Style, color & shadow">
          <ButtonStyleControls
            settings={((section as HomepageSection & { settings?: Record<string, unknown> }).settings ||
              {}) as BuilderButtonStyleSettings}
            onChange={(patch) =>
              onUpdate({
                settings: {
                  ...((section as HomepageSection & { settings?: Record<string, unknown> }).settings || {}),
                  ...patch,
                },
              } as Partial<HomepageSection>)
            }
          />
        </SidebarSection>
      )}

      <SidebarSection
        title={section.type === 'footer' ? 'Footer' : 'Content'}
        icon={<FiSliders />}
        description="Block settings"
      >
        {section.type === 'footer' && websiteConfig && onUpdateWebsiteConfig && (
          <FooterSettingsEditor
            siteSettings={websiteConfig.siteSettings}
            websiteConfig={websiteConfig}
            onUpdateWebsiteConfig={onUpdateWebsiteConfig}
            embedded
          />
        )}
        {section.type === 'text' && <TextSectionEditor section={section as any} onUpdate={onUpdate} />}
        {section.type === 'carousel' && (
          <CarouselSectionEditor
            section={section as any}
            storeId={storeId}
            websiteConfig={websiteConfig}
            onUpdate={onUpdate}
          />
        )}
        {section.type === 'faq' && <FaqSectionEditor section={section as any} onUpdate={onUpdate} />}
        {section.type === 'embed' && <EmbedSectionEditor section={section as any} onUpdate={onUpdate} />}
        {section.type === 'divider' && <DividerSectionEditor section={section as any} onUpdate={onUpdate} />}
        {section.type === 'featured-products' && (
          <FeaturedProductsEditor section={section as any} onUpdate={onUpdate} />
        )}
        {section.type === 'category-showcase' && (
          section.content.variantShowcase?<VariantEditor items={[section.content.variantShowcase]} storeId={storeId}
            save={([f])=>onUpdate({content:{...section.content,variantShowcase:f},settings:{...section.settings,title:f.title}})}/>:<CategoryShowcaseEditor
            section={section as any}
            storeId={storeId}
            websiteConfig={websiteConfig}
            onUpdate={onUpdate}
          />
        )}
        {section.type === 'product-grid' && <ProductGridEditor section={section as any} onUpdate={onUpdate} />}
        {section.type === 'full-product-list' && (
          <FullProductListEditor section={section as any} onUpdate={onUpdate} />
        )}
        {section.type === 'testimonials' && (
          <TestimonialsSectionEditor section={section as any} storeId={storeId} onUpdate={onUpdate} />
        )}
        {section.type === 'content-grid' && (
          <ContentGridSectionEditor section={section as any} storeId={storeId} onUpdate={onUpdate} />
        )}
        {section.type === 'freeform' && onSelectFreeformElement && (
          <FreeformSectionEditor
            section={section as FreeformSection & { id: string }}
            storeId={storeId}
            selectedElementId={selectedFreeformElementId}
            onSelectElement={onSelectFreeformElement}
            onUpdate={onUpdate}
          />
        )}
        {section.type !== 'footer' && !DEDICATED_EDITOR_TYPES.includes(section.type) && (
          <GenericSectionEditor
            section={section}
            storeId={storeId}
            websiteConfig={websiteConfig}
            onUpdate={onUpdate}
            showBannerClickTarget={false}
          />
        )}
      </SidebarSection>
    </div>
  );
}
