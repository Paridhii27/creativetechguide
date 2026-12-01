/** View modes from DESIGN.md. Only colour tokens change between them. */
export const VIEW_MODES = ["paper", "night", "blueprint"] as const;
export type ViewMode = (typeof VIEW_MODES)[number];

/**
 * Names people see. The ids above stay as they are (saved choices and `data-theme` use them);
 * only these labels changed: page, screen, drawing.
 */
export const VIEW_MODE_LABELS: Record<ViewMode, string> = {
  paper: "Document",
  night: "Monitor",
  blueprint: "Blueprint",
};

export const VIEW_MODE_KEY = "fg-view-mode";

export function nextViewMode(m: ViewMode): ViewMode {
  return VIEW_MODES[(VIEW_MODES.indexOf(m) + 1) % VIEW_MODES.length];
}

export function isViewMode(v: unknown): v is ViewMode {
  return typeof v === "string" && (VIEW_MODES as readonly string[]).includes(v);
}

/**
 * Runs in <head> before first paint so there's no flash of the wrong mode.
 * Saved choice wins; otherwise Monitor (night) if the system prefers dark, else Document (paper).
 *
 * It also keeps the tab icon (public/icons/<mode>.svg) in step with `data-theme`, however that changes. The link is
 * this script's own, replaced rather than edited so browsers notice; the page declares no other tab icon, and
 * /favicon.ico covers anything that doesn't run scripts.
 */
export const VIEW_MODE_SCRIPT = `(function(){var d=document.documentElement,v=${JSON.stringify(VIEW_MODES)};try{var m=localStorage.getItem(${JSON.stringify(
  VIEW_MODE_KEY,
)});if(v.indexOf(m)<0){m=matchMedia("(prefers-color-scheme: dark)").matches?"night":"paper"}d.dataset.theme=m}catch(e){}function icon(){var t=d.dataset.theme;if(v.indexOf(t)<0)return;var h="/icons/"+t+".svg",o=document.getElementById("mode-icon");if(o&&o.getAttribute("href")===h)return;var l=document.createElement("link");l.id="mode-icon";l.rel="icon";l.type="image/svg+xml";l.href=h;if(o)o.remove();document.head.appendChild(l)}new MutationObserver(icon).observe(d,{attributeFilter:["data-theme"]});icon()})();`;
