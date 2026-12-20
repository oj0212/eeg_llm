import { useState } from "react";
import { readPref, setPref, type ThemePref } from "../lib/theme";
import { IconMonitor, IconMoon, IconSun } from "./Icons";

const OPTIONS: { value: ThemePref; label: string; Icon: typeof IconSun }[] = [
  { value: "light", label: "Light", Icon: IconSun },
  { value: "dark", label: "Dark", Icon: IconMoon },
  { value: "system", label: "System", Icon: IconMonitor },
];

export function ThemeSwitcher() {
  const [pref, setLocal] = useState<ThemePref>(() => readPref());
  return (
    <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1">
      {OPTIONS.map(({ value, label, Icon }) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={pref === value}
          title={label}
          onClick={() => {
            setPref(value);
            setLocal(value);
          }}
          className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium ${
            pref === value ? "bg-surface text-ink shadow-sm" : "text-slate-500 hover:text-ink"
          }`}
        >
          <Icon width={15} height={15} />
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}
