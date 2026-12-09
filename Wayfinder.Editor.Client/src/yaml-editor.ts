/**
 * Public entry point for the YAML editor on its own
 * (vite.wayfinder-yaml-editor.config.ts builds it into wayfinder-yaml-editor.js).
 *
 * Importing this module registers <wayfinder-definition-editor>: the YAML editor the service blueprint
 * editor's Definition tab uses, with line numbers, highlighting, search and the host's diagnostics on their
 * lines, for any host whose people edit YAML files, such as Wayfinder Exchange's mapping workbench. It
 * carries none of the blueprint editor.
 */

import './service-blueprint-editor/wayfinder-definition-editor.js';

export { WayfinderDefinitionEditorElement } from './service-blueprint-editor/wayfinder-definition-editor.js';
