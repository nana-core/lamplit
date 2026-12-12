import {defineConfig, type Plugin} from 'vite';
import react from '@vitejs/plugin-react';

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self'",
  "media-src 'self'",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

const READER_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' blob:",
  "img-src 'self' data: blob:",
  "font-src 'self' data: blob:",
  "connect-src 'self' blob:",
  "manifest-src 'self'",
  "worker-src 'self' blob:",
  "media-src 'self' blob:",
  "frame-src blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

function cspPlugin(): Plugin {
  return {
    name: 'dd-shell-csp',
    apply: 'build',
    transformIndexHtml(html, ctx) {
      const csp = /(^|\/)read\.html$/.test(ctx.path) ? READER_CSP : CSP;
      return html.replace('<!--CSP-->', `<meta http-equiv="Content-Security-Policy" content="${csp}" />`);
    },
  };
}

export default defineConfig({
  plugins: [react(), cspPlugin()],
  server: {host: '127.0.0.1', port: 5317, strictPort: true},
  preview: {host: '127.0.0.1', port: 5318, strictPort: true},
  build: {sourcemap: false, rollupOptions: {input: {main: 'index.html', poker: 'poker.html', read: 'read.html', memory: 'memory.html', prompts: 'prompts.html'}}},
});
