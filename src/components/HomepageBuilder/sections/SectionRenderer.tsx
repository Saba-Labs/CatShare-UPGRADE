import EssentialPage from '../EssentialPage';
import {isStorePage} from '../storePages';
import {ShopTiles} from '../../../variants/ShopByVariant';
import React from 'react';
import type { ProductWithCatalogueData } from '../../../config/catalogueProductUtils';
import { HomepageSection, ThemeSettings } from '../../../types/homepage';
import '../../../styles/storefront-responsive.css';
import CarouselSectionView from './CarouselSectionView';
import TextSectionView from './TextSectionView';
import ImageSectionView from './ImageSectionView';
import BannerSectionView from './BannerSectionView';
import FeaturedProductsSectionView from './FeaturedProductsSectionView';
import CategoryShowcaseSectionView from './CategoryShowcaseSectionView';
import ProductGridSectionView from './ProductGridSectionView';
import FullProductListSectionView from './FullProductListSectionView';
import AnnouncementSectionView from './AnnouncementSectionView';
import CTASectionView from './CTASectionView';
import VideoSectionView from './VideoSectionView';
import TestimonialsSectionView from './TestimonialsSectionView';
import FooterSectionView from './FooterSectionView';
import FeatureCardSectionView from './FeatureCardSectionView';
import TwoColumnContentSectionView from './TwoColumnContentSectionView';
import ContentGridSectionView from './ContentGridSectionView';
import DividerSectionView from './DividerSectionView';
import FaqSectionView from './FaqSectionView';
import EmbedSectionView from './EmbedSectionView';
import FreeformSectionView from './FreeformSectionView';
import type { FreeformElementType, FreeformSection } from '../../../types/homepage';

interface SectionRendererProps {
  section: HomepageSection & { id: string };
  blockHeightPx?: number;
  theme?: ThemeSettings;
  storeId?: string;
  editMode?: boolean;
  selectedFreeformElementId?: string | null;
  onSelectFreeformElement?: (elementId: string | null) => void;
  onAddFreeformLayer?: (type: FreeformElementType) => void;
  onActivateFreeform?: () => void;
  onUpdateSection?: (updates: Partial<HomepageSection>) => void;
  builderCanvas?: boolean;
  onProductPreview?: (product: ProductWithCatalogueData) => void;
  onCategoryPreview?: (category: { id: string; label: string }) => void;
}

function SectionBody({
  section,
  blockHeightPx,
  theme,
  storeId,
  editMode = false,
  selectedFreeformElementId = null,
  onSelectFreeformElement,
  onAddFreeformLayer,
  onActivateFreeform,
  onUpdateSection,
  builderCanvas = false,
  onProductPreview,
  onCategoryPreview,
}: SectionRendererProps) {
  const commonProps = {
    section,
    theme,
    storeId,
    editMode,
    onUpdateSection,
    builderCanvas,
    onProductPreview,
    onCategoryPreview,
  };

  switch (section.type) {
    case 'carousel':
      return <CarouselSectionView {...commonProps} section={section as any} blockHeightPx={blockHeightPx} />;
    case 'text':
      return <TextSectionView {...commonProps} section={section as any} />;
    case 'image':
      return <ImageSectionView {...commonProps} section={section as any} />;
    case 'banner':
      return <BannerSectionView {...commonProps} section={section as any} />;
    case 'featured-products':
      return <FeaturedProductsSectionView {...commonProps} section={section as any} />;
    case 'category-showcase':
      if(section.content.variantShowcase)return <ShopTiles facet={section.content.variantShowcase} preview={editMode||builderCanvas}/>;
      return <CategoryShowcaseSectionView {...commonProps} section={section as any} />;
    case 'product-grid':
      return <ProductGridSectionView {...commonProps} section={section as any} />;
    case 'full-product-list':
      return <FullProductListSectionView {...commonProps} section={section as any} />;
    case 'announcement':
      return <AnnouncementSectionView {...commonProps} section={section as any} />;
    case 'cta':
      return <CTASectionView {...commonProps} section={section as any} />;
    case 'video':
      return <VideoSectionView {...commonProps} section={section as any} />;
    case 'testimonials':
      return <TestimonialsSectionView {...commonProps} section={section as any} />;
    case 'footer':
      return <FooterSectionView {...commonProps} section={section as any} />;
    case 'feature-card':
      return <FeatureCardSectionView {...commonProps} section={section as any} />;
    case 'two-column-content':
      return <TwoColumnContentSectionView {...commonProps} section={section as any} />;
    case 'content-grid':
      return <ContentGridSectionView {...commonProps} section={section as any} />;
    case 'divider':
      return <DividerSectionView section={section as any} />;
    case 'faq':
      return <FaqSectionView {...commonProps} section={section as any} />;
    case 'embed':
      return <EmbedSectionView {...commonProps} section={section as any} />;
    case 'freeform':
      return (
        <FreeformSectionView
          section={section as FreeformSection & { id: string }}
          theme={theme}
          storeId={storeId}
          editMode={editMode}
          selectedElementId={selectedFreeformElementId}
          onSelectElement={onSelectFreeformElement}
          onAddLayer={onAddFreeformLayer}
          onActivate={onActivateFreeform}
          onUpdateSection={onUpdateSection as (u: Partial<FreeformSection>) => void}
        />
      );
    default:
      return (
        <div style={{ padding: '20px', background: '#fee2e2', borderRadius: '8px', color: '#dc2626' }}>
          Unknown section type: {(section as any).type}
        </div>
      );
  }
}

import '../studio.css';
import {ShopDesign} from '../../WebsiteBuilder/ShopDesign';
export default function SectionRenderer(props:SectionRendererProps){
 const {section,theme}=props;
 if(section.type==='faq'){
   const kind=(section.settings as {essential?:string}).essential;
   if(kind && isStorePage(kind))return <EssentialPage key={section.id} section={section} kind={kind} accent={theme?.primaryColor}
     editing={props.editMode} preview={props.builderCanvas} update={props.onUpdateSection}/>;
 }
 const s:Record<string,string>={...theme?.studio,...(section.settings as {studio?:Record<string,string>})?.studio};
 if(!Object.keys(s).length||['freeform','footer','divider'].includes(section.type))return <SectionBody {...props}/>;
 return <div className="cs-design" data-hero={s.hero} data-focus={s.focus} data-categories={s.categories}
  data-cards={s.cards} data-type={s.type} data-button={s.button} data-space={s.space}
  data-motion={s.motion} data-edge={s.edge} data-kind={section.type}
  style={{['--cs-accent' as string]:theme?.primaryColor||'#a33457',['--cs-paper' as string]:theme?.backgroundColor||'#fff'}}>
  <ShopDesign.Provider value={s}><SectionBody {...props}/></ShopDesign.Provider>
 </div>;
}
