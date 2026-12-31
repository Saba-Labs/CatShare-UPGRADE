// Separate entry. Never import App, auth, subscription or seller services here.
import { WEBSITE_TEMPLATES } from '../config/websiteTemplates';
import { start } from './workspace.js';
start(WEBSITE_TEMPLATES.filter(t=>!t.comingSoon), async () => {
  const {default:Zip}=await import('jszip');
  return new Zip();
});
