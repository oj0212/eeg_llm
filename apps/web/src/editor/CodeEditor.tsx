import { useEffect, useRef, useState } from "react";
import { onThemeChange } from "../lib/theme";
import Editor, { type OnMount } from "@monaco-editor/react";
import type { Language, PasteRule } from "@platform/shared";
import "./monacoSetup";
import { MONACO_LANGUAGE } from "./languages";
import { clipboard } from "../lib/clipboard";

export interface PasteInfo {
  text: string;
  source: "internal" | "external";
  blocked: boolean;
}

interface Props {
  value: string;
  language: Language;
  readOnly: boolean;
  pasteRule: PasteRule;
  onChange: (code: string) => void;
  onPaste: (info: PasteInfo) => void;
  onRun?: () => void;
}

/** Monaco with paste interception: external pastes are blocked when the rule says so; every paste is reported. */
export default function CodeEditor({ value, language, readOnly, pasteRule, onChange, onPaste, onRun }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  useEffect(() => onThemeChange(setTheme), []);
  const latest = useRef({ pasteRule, onPaste, onRun });
  latest.current = { pasteRule, onPaste, onRun };

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    // Capture phase on an ancestor runs before Monaco's own textarea handler, so a blocked paste never lands.
    const handler = (e: ClipboardEvent) => {
      const text = e.clipboardData?.getData("text/plain") ?? "";
      if (!text) return;
      const source = clipboard.isInternal(text) ? "internal" : "external";
      const blocked = source === "external" && latest.current.pasteRule === "deny";
      if (blocked) {
        e.preventDefault();
        e.stopPropagation();
      }
      latest.current.onPaste({ text, source, blocked });
    };
    el.addEventListener("paste", handler, true);
    return () => el.removeEventListener("paste", handler, true);
  }, []);

  const onMount: OnMount = (editor, monaco) => {
    // Monaco measures character widths once; if IBM Plex Mono arrives later, text and cursor drift apart.
    document.fonts?.ready.then(() => monaco.editor.remeasureFonts()).catch(() => undefined);
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => latest.current.onRun?.());
  };

  return (
    <div ref={host} className="h-full min-h-[12rem]" data-testid="code-editor">
      <Editor
        value={value}
        language={MONACO_LANGUAGE[language]}
        theme={theme === "dark" ? "platform-dark" : "platform-light"}
        onChange={(v) => onChange(v ?? "")}
        onMount={onMount}
        loading={<p className="p-4 text-sm text-slate-400">Loading editor…</p>}
        options={{
          readOnly,
          fontSize: 14,
          fontFamily: "'IBM Plex Mono', ui-monospace, Menlo, monospace",
          padding: { top: 12 },
          minimap: { enabled: true },
          scrollBeyondLastLine: false,
          automaticLayout: true,
          tabSize: 4,
          insertSpaces: true,
          wordWrap: "off",
          renderWhitespace: "selection",
          bracketPairColorization: { enabled: true },
          // No inline AI-style suggestions: the chat panel is the only AI, so all AI help is logged.
          inlineSuggest: { enabled: false },
          quickSuggestions: { other: true, comments: false, strings: false },
        }}
      />
    </div>
  );
}
