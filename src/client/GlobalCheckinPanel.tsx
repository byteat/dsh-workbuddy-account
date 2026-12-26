// @ts-nocheck
/**
 * Shared constants, locale dictionaries and helpers for the merged two-region
 * check-in settings surface (UnifiedSettingsPanel, GeneralSettings, HoverCard).
 *
 * The standalone CheckinPanel component was removed: it had no import or mount
 * anywhere in the plugin and duplicated the unified settings page.
 *
 * @module dsh-workbuddy-account/client/GlobalCheckinPanel
 */

import { createElement as h } from "react"

const NS = "settings.dsh-workbuddy-account-checkin";

const API = {
  state: "plugins/dsh-workbuddy-account/global-checkin/state",
  checkin: "plugins/dsh-workbuddy-account/global-checkin/checkin",
  refresh: "plugins/dsh-workbuddy-account/global-checkin/refresh",
  balances: "plugins/dsh-workbuddy-account/global-checkin/balances",
  settings: "plugins/dsh-workbuddy-account/global-checkin/settings",
  clearHistory: "plugins/dsh-workbuddy-account/global-checkin/clear-history",
};

export const C = {
  border: "var(--dsw-alias-border-l2, rgba(128,128,128,.22))",
  borderSoft: "var(--dsw-alias-border-l1, rgba(128,128,128,.14))",
  card: "var(--dsw-alias-bg-layer-2, rgba(128,128,128,.06))",
  cardStrong: "var(--dsw-alias-bg-layer-3, rgba(128,128,128,.1))",
  sub: "var(--dsw-alias-label-secondary, rgba(128,128,128,.95))",
  brand: "#2F7CF6",
  brandDark: "#1F63D6",
  green: "#12A150",
  amber: "#D97706",
  red: "#E5484D",
  gray: "#8A8F98",
};

const zh = {
  "nav.panel": "WorkBuddy Ai签到",
  "summary.totalCreditsUnknown": "暂未读取到可用积分",
  "history.empty": "还没有签到记录。首次自动签到会在所选时间前后 30 分钟内随机执行，也可以点击「立即全部签到」。",
  "history.line": "新签 {claimed} · 已签 {already} · 失败 {failed} · 本次 +{gained}",
  "history.trigger.auto": "自动",
  "history.trigger.auto-retry": "自动重试",
  "history.trigger.manual": "手动",
  "history.trigger.tool": "对话",
  "history.trigger.cli": "命令行",
  "history.trigger.refresh": "刷新",
  "settings.hour": "自动签到时间",
  "settings.hourHint": "在所选时间前后 30 分钟内随机取一个时间点，为国内版与国际版全部插件 OAuth 账号同时签到一次（已签到的自动跳过）；如果当时电脑未开机，会在下次启动后补签。",
  "settings.retry": "失败重试间隔",
  "settings.retryHint": "有账号签到失败时，每隔这么久重试一次；全部成功后当天不再重复执行。",
  "settings.minutes": "{n} 分钟",
  "time.today": "今天 {time}",
  "time.tomorrow": "明天 {time}",
  "time.off": "已关闭",
  "time.now": "即将执行",
  "footer.note": "本插件只负责插件 OAuth 登录账号的每日签到：不切换账号、不写入桌面端登录态。若账号登录失效，请重新点击「网页登录」。",
};

const en = {
  "nav.panel": "WorkBuddy Ai签到",
  "summary.totalCreditsUnknown": "Available credits not read yet",
  "history.empty": "No check-in records yet. The first automatic run happens at a random time within ±30 min of the selected hour, or click “Check in all now”.",
  "history.line": "New {claimed} · Already {already} · Failed {failed} · +{gained} credits",
  "history.trigger.auto": "Auto",
  "history.trigger.auto-retry": "Auto retry",
  "history.trigger.manual": "Manual",
  "history.trigger.tool": "Agent",
  "history.trigger.cli": "CLI",
  "history.trigger.refresh": "Refresh",
  "settings.hour": "Auto check-in time",
  "settings.hourHint": "Runs once at a random time within ±30 min of the selected hour for all plugin OAuth accounts in both regions (already checked-in accounts are skipped). If the computer was off, the run catches up on next launch.",
  "settings.retry": "Retry interval",
  "settings.retryHint": "When any account fails, retry after this interval; once all succeed, no more runs happen that day.",
  "settings.minutes": "{n} min",
  "time.today": "Today {time}",
  "time.tomorrow": "Tomorrow {time}",
  "time.off": "Off",
  "time.now": "Due now",
  "footer.note": "This plugin only checks in plugin OAuth accounts: it never switches accounts or writes desktop login state. If a session expires, run 「网页登录」 (Web sign-in) again.",
};

function interpolate(template, params) {
  return String(template).replace(/\{(\w+)\}/g, (match, key) => {
    if (params && params[key] !== undefined && params[key] !== null) return String(params[key]);
    return match;
  });
}

export function makeTranslator(provided) {
  let lang = "zh";
  try {
    lang = String((document.documentElement && document.documentElement.lang) || navigator.language || "zh").toLowerCase();
  } catch {
    lang = "zh";
  }
  const dict = lang.startsWith("zh") ? zh : en;
  return (key, params) => {
    if (typeof provided === "function") {
      try {
        const value = params === undefined ? provided(key) : provided(key, params);
        if (typeof value === "string" && value !== "" && value !== key) return value;
      } catch {
        // fall back to the local dictionary
      }
    }
    const template = dict[key] !== undefined ? dict[key] : zh[key] !== undefined ? zh[key] : key;
    return params === undefined ? template : interpolate(template, params);
  };
}

export function formatNumber(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "0";
  const rounded = Math.round(n * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded).replace(/0+$/, "").replace(/\.$/, "");
}

export function pad2(n) {
  return String(n).padStart(2, "0");
}

function formatClock(ms) {
  const date = new Date(ms);
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function formatDateTime(ms) {
  const date = new Date(ms);
  return `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function formatNext(ms, nowMs, t) {
  if (!ms || !Number.isFinite(Number(ms))) return t("time.off");
  const now = new Date(nowMs || Date.now());
  const target = new Date(ms);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTarget = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
  const dayDiff = Math.round((startOfTarget - startOfToday) / 86400000);
  if (ms <= (nowMs || Date.now()) + 1500) return t("time.now");
  const clock = formatClock(ms);
  if (dayDiff === 0) return t("time.today", { time: clock });
  if (dayDiff === 1) return t("time.tomorrow", { time: clock });
  return `${pad2(target.getMonth() + 1)}-${pad2(target.getDate())} ${clock}`;
}

export function triggerLabel(trigger, t) {
  const key = `history.trigger.${trigger || "manual"}`;
  const label = t(key);
  return label === key ? String(trigger || "") : label;
}

function CheckGlyph(props) {
  const size = props && props.size ? props.size : 18;
  return h(
    "svg",
    { width: size, height: size, viewBox: "0 0 24 24", fill: "none", "aria-hidden": "true" },
    h("circle", { cx: 12, cy: 12, r: 9.2, stroke: "currentColor", strokeOpacity: 0.35, strokeWidth: 1.8 }),
    h("path", {
      d: "M7.8 12.4l2.8 2.8 5.7-6",
      stroke: "currentColor",
      strokeWidth: 2.2,
      strokeLinecap: "round",
      strokeLinejoin: "round",
    }),
  );
}

function LockGlyph(props) {
  const size = props && props.size ? props.size : 14;
  return h(
    "svg",
    { width: size, height: size, viewBox: "0 0 24 24", fill: "none", "aria-hidden": "true" },
    h("rect", { x: 5.5, y: 10.5, width: 13, height: 9.5, rx: 2.2, stroke: "currentColor", strokeWidth: 1.8 }),
    h("path", { d: "M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" }),
  );
}

export {
  CheckGlyph, LockGlyph, zh, en, NS, API,
  cardStyle, subStyle, buttonBase, primaryButton, secondaryButton, disabledStyle, selectStyle,
};

const cardStyle = {
  border: `1px solid ${C.border}`,
  borderRadius: 14,
  background: C.card,
  padding: "14px 16px",
};
const subStyle = { color: C.sub, fontSize: 12, lineHeight: 1.5 };
const buttonBase = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 6,
  border: "1px solid transparent",
  borderRadius: 10,
  padding: "8px 14px",
  fontSize: 13,
  fontWeight: 550,
  lineHeight: 1.2,
  cursor: "pointer",
  transition: "background .15s ease, border-color .15s ease, opacity .15s ease",
  whiteSpace: "nowrap",
  fontFamily: "inherit",
};
const primaryButton = Object.assign({}, buttonBase, {
  background: C.brand,
  color: "#FFFFFF",
});
const secondaryButton = Object.assign({}, buttonBase, {
  background: "transparent",
  color: "inherit",
  border: `1px solid ${C.border}`,
});
const disabledStyle = { opacity: 0.55, cursor: "not-allowed" };
const selectStyle = {
  border: `1px solid ${C.border}`,
  borderRadius: 8,
  background: C.cardStrong,
  color: "inherit",
  padding: "6px 8px",
  fontSize: 13,
  fontFamily: "inherit",
};
