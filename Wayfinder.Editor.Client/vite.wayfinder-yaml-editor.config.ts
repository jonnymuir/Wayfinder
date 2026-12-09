import { defineConfig } from 'vite';

// A dedicated build step for wayfinder-yaml-editor.js: the YAML editor alone, for a host whose people edit
// YAML files but not service blueprints. Like wayfinder-expression-editor.js, it keeps its named exports,
// and CodeMirror is inlined rather than split into a hashed chunk, so the bundle is one file with a fixed
// name that a host can serve or embed without knowing what else the build wrote.
export default defineConfig({
  build: {
    outDir: '../Wayfinder.Editor/wwwroot/dist',
    // The other build steps have already written to this directory; this one only adds to it.
    emptyOutDir: false,
    sourcemap: true,
    rollupOptions: {
      input: { 'wayfinder-yaml-editor': 'src/yaml-editor.ts' },
      output: {
        format: 'es',
        entryFileNames: '[name].js',
        inlineDynamicImports: true,
      },
      preserveEntrySignatures: 'strict',
    },
  },
});
