import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://maidaanwa.vercel.app',          // for the picture in shared links; change it with the web address, also in public/robots.txt and public/sitemap.xml
  devToolbar: { enabled: false },
  build: { inlineStylesheets: 'always' },
});
