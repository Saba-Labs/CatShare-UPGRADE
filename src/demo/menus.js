// Only update navigation in the local fashion demo. Keep draft and published edits separate.
export function arrangeDemoMenus(layout){
  const site=layout?.websiteConfig;
  if(!site?.siteSettings)return;
  const settings=site.siteSettings;
  settings.headerShowCart??=true;
  const footer=new Set(settings.footerColumns?.flatMap(column=>column.links.map(link=>link.href)));
  const below=new Set((site.pages.custom||[]).filter(page=>['lookbook','quality','shopping-guide'].includes(page.slug) ||
    page.layout.sections.some(section=>section.settings?.essential)).map(page=>'/'+page.slug));
  const keep=link=>!(below.has(link.href)&&footer.has(link.href));
  settings.navItems=settings.navItems.filter(keep).map(link=>link.children?
    {...link,children:link.children.filter(keep)}:link);
}
