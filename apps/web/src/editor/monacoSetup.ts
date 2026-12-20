/**
 * Loads Monaco from our own bundle (not a CDN) with only the editor core and
 * the languages we teach, so the lazy chunk stays small and works offline-ish.
 */
import * as monaco from "monaco-editor/esm/vs/editor/editor.api";
import "monaco-editor/esm/vs/basic-languages/python/python.contribution";
import "monaco-editor/esm/vs/basic-languages/javascript/javascript.contribution";
import "monaco-editor/esm/vs/basic-languages/cpp/cpp.contribution";
import "monaco-editor/esm/vs/basic-languages/java/java.contribution";
import EditorWorker from "monaco-editor/esm/vs/editor/editor.worker?worker";
import { loader } from "@monaco-editor/react";

self.MonacoEnvironment = { getWorker: () => new EditorWorker() };
loader.config({ monaco });

// Editor themes that match the app's light and dark surfaces.
monaco.editor.defineTheme("platform-light", {
  base: "vs",
  inherit: true,
  rules: [],
  colors: {
    "editor.background": "#ffffff",
    "editorLineNumber.foreground": "#a3abb5",
    "editorLineNumber.activeForeground": "#3c434c",
    "editor.lineHighlightBackground": "#f3f5f7",
    "editor.lineHighlightBorder": "#00000000",
    "editorGutter.background": "#ffffff",
    "editor.selectionBackground": "#cfe6e2",
  },
});
monaco.editor.defineTheme("platform-dark", {
  base: "vs-dark",
  inherit: true,
  rules: [],
  colors: {
    "editor.background": "#1d2024",
    "editorLineNumber.foreground": "#5d656f",
    "editorLineNumber.activeForeground": "#c5cbd2",
    "editor.lineHighlightBackground": "#24282d",
    "editor.lineHighlightBorder": "#00000000",
    "editorGutter.background": "#1d2024",
    "editor.selectionBackground": "#2a4a47",
  },
});

export { monaco };
