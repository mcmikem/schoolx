"use client";
import { ReactNode, useEffect } from "react";
import { useAuth } from "@/lib/auth-context";
import { useTheme } from "@/lib/theme-context";

/** The dark theme's page colour, which dark tints blend toward. */
const DARK_SURFACE = "#10141a";

/**
 * Build a real tint ramp from a brand hex color. In light mode low shades blend
 * toward white and high shades deepen toward black. Dark mode runs the other
 * way, matching the dark ramp in globals.css: low shades are tinted dark
 * surfaces and high shades are light enough to read as text on them.
 */
export function generateMonochromePalette(base: string, dark = false) {
  const low = dark ? DARK_SURFACE : "#ffffff";
  const high = dark ? "#ffffff" : "#000000";
  const [l50, l100, l200, l300, l400] = dark ? [0.86, 0.78, 0.66, 0.52, 0.36] : [0.93, 0.82, 0.62, 0.42, 0.22];
  const [h600, h700, h800, h900] = dark ? [0.15, 0.35, 0.55, 0.78] : [0, 0.15, 0.3, 0.45];
  return {
    "--primary-50": mixToward(base, low, l50),
    "--primary-100": mixToward(base, low, l100),
    "--primary-200": mixToward(base, low, l200),
    "--primary-300": mixToward(base, low, l300),
    "--primary-400": mixToward(base, low, l400),
    "--primary-500": base,
    "--primary-600": mixToward(base, high, h600),
    "--primary-700": mixToward(base, high, h700),
    "--primary-800": mixToward(base, high, h800),
    "--primary-900": mixToward(base, high, h900),
  } as Record<string, string>;
}

/** Blend a hex color toward a target hex by `amount` (0..1). */
export function mixToward(hex: string, target: string, amount: number): string {
  const parse = (h: string): [number, number, number] => {
    const full = h.replace("#", "");
    const six =
      full.length === 3
        ? full
            .split("")
            .map((c) => c + c)
            .join("")
        : full;
    return [parseInt(six.slice(0, 2), 16), parseInt(six.slice(2, 4), 16), parseInt(six.slice(4, 6), 16)];
  };
  const [r, g, b] = parse(hex);
  const [tr, tg, tb] = parse(target);
  const mix = (c: number, t: number) => Math.round(c + (t - c) * amount);
  const toHex = (n: number) => n.toString(16).padStart(2, "0");
  return `#${toHex(mix(r, tr))}${toHex(mix(g, tg))}${toHex(mix(b, tb))}`;
}

export default function BrandProvider({ children }: { children: ReactNode }) {
  const { school } = useAuth();
  const { theme } = useTheme();

  useEffect(() => {
    const root = document.documentElement;
    const isDark = theme === "dark";
    const base = school?.primary_color || "#005ce6";
    const accent = school?.accent_color || "#f97316";
    // In dark mode the brand color is lightened so solid fills and text stay
    // readable against dark surfaces (the inline var otherwise pins the light
    // value and the stylesheet token can never apply).
    const primary = isDark ? mixToward(base, "#ffffff", 0.55) : base;
    const accentColor = isDark ? mixToward(accent, "#ffffff", 0.45) : accent;

    root.style.setProperty("--primary", primary);
    root.style.setProperty("--accent", accentColor);
    root.style.setProperty("--on-primary", isDark ? "#0b1420" : "#ffffff");
    root.style.setProperty("--on-secondary", isDark ? "#031712" : "#ffffff");

    const palette = generateMonochromePalette(primary, isDark);
    for (const [varName, value] of Object.entries(palette)) {
      root.style.setProperty(varName, value);
    }

    const accentPalette = generateMonochromePalette(accentColor, isDark);
    for (const [varName, value] of Object.entries(accentPalette)) {
      root.style.setProperty(varName.replace("--primary", "--accent"), value);
    }

    root.style.setProperty("--primary-soft", `${primary}1A`);
    root.style.setProperty("--primary-dim", `${primary}66`);
    root.style.setProperty("--primary-glass", `${primary}33`);
    root.style.setProperty("--accent-soft", `${accentColor}1A`);
    root.style.setProperty("--accent-dim", `${accentColor}66`);
    root.style.setProperty("--accent-glass", `${accentColor}33`);
  }, [school?.primary_color, school?.accent_color, theme]);

  return <>{children}</>;
}
