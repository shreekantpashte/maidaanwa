import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://maidaanwa.vercel.app',          // for the picture in shared links; change it with the web address
  devToolbar: { enabled: false },
  build: { inlineStylesheets: 'always' },
});
