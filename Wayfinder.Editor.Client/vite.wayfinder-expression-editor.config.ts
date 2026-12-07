import { defineConfig } from 'vite';

// A dedicated build step for wayfinder-expression-editor.js: the calculation expression editor
// alone, for a host that needs expression fields but not the service blueprint editor. It keeps
// its named exports for the same reason vite.wayfinder-elements.config.ts does. CodeMirror is
// inlined rather than split into a hashed chunk, so the bundle is one file with a fixed name that
// a host can serve or embed without knowing what else the build wrote.
export default defineConfig({
  build: {
    outDir: '../Wayfinder.Editor/wwwroot/dist',
    // The other two build steps have already written to this directory; this one only adds to it.
    emptyOutDir: false,
    sourcemap: true,
    rollupOptions: {
      input: { 'wayfinder-expression-editor': 'src/expression-editor.ts' },
      output: {
        format: 'es',
        entryFileNames: '[name].js',
        inlineDynamicImports: true,
      },
      preserveEntrySignatures: 'strict',
    },
  },
});
