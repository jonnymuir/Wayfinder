/**
 * Public entry point for the calculation expression editor on its own
 * (vite.wayfinder-expression-editor.config.ts builds it into wayfinder-expression-editor.js).
 *
 * Importing this module registers <wayfinder-calculation-expression-editor>: the same
 * syntax-highlighted, inline-diagnostic editor with completions for the whole calculation language
 * that the service blueprint editor uses, for any host whose people write calculation expressions,
 * such as Wayfinder Exchange's mapping workbench. It carries none of the blueprint editor.
 */

import './service-blueprint-editor/wayfinder-calculation-expression-editor.js';

export { WayfinderCalculationExpressionEditorElement } from './service-blueprint-editor/wayfinder-calculation-expression-editor.js';
export type { ExpressionCompletionItem } from './service-blueprint-editor/wayfinder-calculation-expression-editor.js';
