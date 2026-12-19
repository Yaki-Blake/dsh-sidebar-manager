window.__ModuleLoader__.load({
  id: 'dsh-sidebar-manager',
  factory(require) {
    function createLeft(require) {

    var module = { exports: {} };
    var exports = module.exports;

    const React = require("react");
    const h = React.createElement;
    const { useState, useEffect } = React;
    const useSyncExternalStore = React.useSyncExternalStore;

    const FIXED_ID = "plugins";
    const BRIDGE_PATH = "api/dsh-sidebar-manager/settings";
    const LS_KEY = "dsh-sidebar-manager.hidden.v1";
    const CSS_TAG_ID = "dsh-sidebar-manager/style";
    const IS_ZH = typeof navigator !== "undefined" && /^zh/i.test(navigator.language || "");
    const tx = (zh, en) => (IS_ZH ? zh : en);

    //#region settings store
    function readLocal() {
      try {
        const raw = localStorage.getItem(LS_KEY);
        if (!raw) return [];
        const value = JSON.parse(raw);
        return Array.isArray(value) ? value.filter((id) => typeof id === "string") : [];
      } catch {
        return [];
      }
    }

    function writeLocal(hidden) {
      try {
        localStorage.setItem(LS_KEY, JSON.stringify([...hidden]));
      } catch {}
    }

    const listeners = new Set();
    let state = {
      hidden: new Set(readLocal()),
      loaded: false,
      saving: false,
      error: null,
      exists: true,
    };

    function emit() {
      for (const fn of [...listeners]) {
        try { fn(); } catch {}
      }
    }

    function subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    }

    function getSnapshot() {
      return state;
    }

    function setState(patch) {
      state = { ...state, ...patch };
      emit();
    }

    function useStore() {
      if (typeof useSyncExternalStore === "function") {
        return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
      }
      const [snap, setSnap] = useState(getSnapshot);
      useEffect(() => subscribe(() => setSnap(getSnapshot())), []);
      return snap;
    }

    function bridgeUrl() {
      try {
        return new URL(BRIDGE_PATH, document.baseURI).toString();
      } catch {
        return "/" + BRIDGE_PATH;
      }
    }

    async function bridgeRequest(body) {
      const response = await fetch(bridgeUrl(), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15000),
      });
      return response.json();
    }

    let loadingPromise = null;
    function loadSettings() {
      if (loadingPromise !== null) return loadingPromise;
      loadingPromise = (async () => {
        try {
          const result = await bridgeRequest({});
          if (!result || result.ok !== true) throw new Error(result?.error || "settings bridge failed");
          const serverHidden = new Set(Array.isArray(result.hidden) ? result.hidden.filter((id) => typeof id === "string") : []);
          if (result.exists === false && state.hidden.size > 0) {
            // First run after a localStorage-only fallback: migrate the local choice to the file.
            const migrated = await bridgeRequest({ hidden: [...state.hidden] });
            if (!migrated || migrated.ok !== true) throw new Error(migrated?.error || "migration failed");
            writeLocal(state.hidden);
            setState({ loaded: true, error: null, exists: true });
          } else {
            writeLocal(serverHidden);
            setState({ hidden: serverHidden, loaded: true, error: null, exists: result.exists !== false });
          }
        } catch (error) {
          setState({ loaded: true, error: String(error?.message ?? error) });
        } finally {
          loadingPromise = null;
        }
      })();
      return loadingPromise;
    }

    function saveHidden(next) {
      const hidden = new Set(next);
      writeLocal(hidden);
      setState({ hidden, saving: true, error: null });
      bridgeRequest({ hidden: [...hidden] }).then((result) => {
        if (!result || result.ok !== true) throw new Error(result?.error || "save failed");
        setState({ saving: false, error: null, loaded: true, exists: true });
      }).catch((error) => {
        setState({ saving: false, error: String(error?.message ?? error) });
      });
    }

    function toggleHidden(id) {
      if (typeof id !== "string" || id === FIXED_ID) return;
      const next = new Set(state.hidden);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      saveHidden(next);
    }

    function showAll() {
      saveHidden(new Set());
    }
    //#endregion

    //#region sidebar entry discovery
    function listPanels(slots) {
      let entries = [];
      try {
        entries = slots.entriesOfSlot("sidebar.panellist") || [];
      } catch {
        return [];
      }
      const seen = new Set();
      const out = [];
      for (const entry of entries) {
        const options = entry && entry.options ? entry.options : {};
        const id = typeof options.id === "string" ? options.id : undefined;
        if (!id || seen.has(id)) continue;
        seen.add(id);
        let label;
        try {
          label = typeof options.label === "function" ? options.label() : options.label;
        } catch {}
        if (typeof label !== "string" || label.trim() === "") label = id;
        out.push({ id, label, order: typeof options.order === "number" ? options.order : 0 });
      }
      out.sort((a, b) => a.order - b.order);
      return out;
    }
    //#endregion

    //#region styles
    function ensureCss() {
      if (typeof document === "undefined") return;
      if (document.querySelector("style[data-plugin-css=" + JSON.stringify(CSS_TAG_ID) + "]") !== null) return;
      const css = [
        '[data-dsm-hidden="true"]{display:none!important}',
        'nav[class*="panelList"] button[class*="panelUnpin"]{display:none!important}',
        '.dsm-card{box-sizing:border-box;width:100%;max-width:760px;display:flex;flex-direction:column;gap:12px;padding:4px 0 12px;color:inherit;font-size:13px;line-height:1.5}',
        '.dsm-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}',
        '.dsm-title{margin:0;font-size:16px;font-weight:600}',
        '.dsm-desc{margin:4px 0 0;opacity:.72;font-size:12px}',
        '.dsm-count{font-size:12px;opacity:.72;white-space:nowrap;padding-top:2px}',
        '.dsm-toolbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
        '.dsm-btn{appearance:none;border:1px solid rgba(127,127,127,.28);background:rgba(127,127,127,.08);color:inherit;border-radius:8px;padding:5px 10px;font:inherit;font-size:12px;cursor:pointer}',
        '.dsm-btn:hover{background:rgba(127,127,127,.16)}',
        '.dsm-btn:disabled{opacity:.45;cursor:default}',
        '.dsm-list{display:flex;flex-direction:column;border:1px solid rgba(127,127,127,.2);border-radius:10px;overflow:hidden}',
        '.dsm-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:9px 12px;border-top:1px solid rgba(127,127,127,.14)}',
        '.dsm-row:first-child{border-top:0}',
        '.dsm-row-main{display:flex;flex-direction:column;min-width:0;gap:2px}',
        '.dsm-row-label{font-size:13px;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
        '.dsm-row-id{font-size:11px;opacity:.55;font-family:ui-monospace,SFMono-Regular,Consolas,monospace}',
        '.dsm-switch{position:relative;flex:0 0 auto;width:38px;height:22px;border-radius:999px;border:1px solid rgba(127,127,127,.28);background:rgba(127,127,127,.25);cursor:pointer;padding:0;transition:background .15s ease}',
        '.dsm-switch[aria-checked="true"]{background:#2f9e6f;border-color:#2f9e6f}',
        '.dsm-switch::after{content:"";position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:#fff;transition:transform .15s ease;box-shadow:0 1px 2px rgba(0,0,0,.25)}',
        '.dsm-switch[aria-checked="true"]::after{transform:translateX(16px)}',
        '.dsm-switch:disabled{opacity:.45;cursor:default}',
        '.dsm-fixed{font-size:11px;opacity:.6;padding:2px 7px;border:1px solid rgba(127,127,127,.25);border-radius:999px;white-space:nowrap}',
        '.dsm-note{font-size:12px;opacity:.65}',
        '.dsm-error{color:#c0392b;font-size:12px}',
        '.dsm-more-row{display:flex;align-items:center;gap:2px}',
        '.dsm-more-open{flex:1 1 auto;min-width:0;display:flex;align-items:center;gap:8px;border:0;background:transparent;color:inherit;font:inherit;text-align:left;padding:6px 8px;border-radius:6px;cursor:pointer}',
        '.dsm-more-open:hover{background:rgba(127,127,127,.14)}',
        '.dsm-more-icon{display:inline-flex;width:16px;height:16px;align-items:center;justify-content:center;flex:0 0 auto}',
        '.dsm-more-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
        '.dsm-more-active{margin-left:auto;font-size:10px;opacity:.7}',
        '.dsm-more-pin{flex:0 0 auto;border:0;background:transparent;color:inherit;font:inherit;font-size:11px;opacity:.65;padding:4px 6px;border-radius:6px;cursor:pointer}',
        '.dsm-more-pin:hover{background:rgba(127,127,127,.14);opacity:1}',
      ].join("");
      const tag = document.createElement("style");
      tag.dataset.plugin = "dsh-sidebar-manager";
      tag.dataset.pluginCss = CSS_TAG_ID;
      tag.textContent = css;
      document.head.appendChild(tag);
    }
    //#endregion

    //#region sidebar DOM sync
    function applyDomHiding(panels) {
      if (typeof document === "undefined") return;
      const hidden = state.hidden;
      const labels = new Map();
      if (hidden.size > 0) {
        for (const panel of panels) {
          if (hidden.has(panel.id)) labels.set(panel.label, panel.id);
        }
      }
      let navs = document.querySelectorAll('nav[class*="panelList"]');
      if (navs.length === 0) {
        navs = [...document.querySelectorAll("nav")].filter((nav) => nav.querySelector('button[aria-haspopup="menu"]') !== null);
      }
      for (const nav of navs) {
        for (const child of nav.children) {
          if (child.tagName !== "DIV") continue;
          const button = child.querySelector('button[aria-label]:not([aria-haspopup])');
          const label = button ? button.getAttribute("aria-label") : null;
          if (label !== null && labels.has(label)) child.setAttribute("data-dsm-hidden", "true");
          else if (child.hasAttribute("data-dsm-hidden")) child.removeAttribute("data-dsm-hidden");
        }
      }
    }

    function startDomSync(ctx) {
      ensureCss();
      let raf = 0;
      const sync = () => {
        raf = 0;
        try { applyDomHiding(listPanels(ctx.slots)); } catch {}
      };
      const schedule = () => {
        if (raf !== 0) return;
        raf = requestAnimationFrame(sync);
      };
      const unsubscribeStore = subscribe(schedule);
      let unsubscribeSlots = () => {};
      try { unsubscribeSlots = ctx.slots.subscribe("sidebar.panellist", schedule); } catch {}
      let observer = null;
      if (typeof MutationObserver !== "undefined") {
        observer = new MutationObserver(schedule);
        observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-label"] });
      }
      schedule();
      return () => {
        if (raf !== 0) cancelAnimationFrame(raf);
        unsubscribeStore();
        try { unsubscribeSlots(); } catch {}
        if (observer) observer.disconnect();
        for (const el of document.querySelectorAll('[data-dsm-hidden="true"]')) el.removeAttribute("data-dsm-hidden");
      };
    }
    //#endregion

    //#region plugin page UI
    function Summary({ slots }) {
      const snap = useStore();
      const panels = listPanels(slots);
      const toggleable = panels.filter((panel) => panel.id !== FIXED_ID);
      const hiddenCount = toggleable.filter((panel) => snap.hidden.has(panel.id)).length;
      const visibleCount = toggleable.length - hiddenCount;
      return h("span", { className: "dsm-note" },
        tx("左侧栏管理：", "Left sidebar manager: "),
        tx(visibleCount + " 个显示 / " + hiddenCount + " 个收进更多", visibleCount + " shown / " + hiddenCount + " in More")
      );
    }

    function ManagerPage({ slots }) {
      const snap = useStore();
      const [panels, setPanels] = useState(() => listPanels(slots));

      useEffect(() => {
        const refresh = () => setPanels(listPanels(slots));
        refresh();
        let unsubscribe = () => {};
        try { unsubscribe = slots.subscribe("sidebar.panellist", refresh); } catch {}
        loadSettings();
        return () => {
          try { unsubscribe(); } catch {}
        };
      }, [slots]);

      const toggleable = panels.filter((panel) => panel.id !== FIXED_ID);
      const hiddenCount = toggleable.filter((panel) => snap.hidden.has(panel.id)).length;
      const visibleCount = toggleable.length - hiddenCount;

      return h("div", { className: "dsm-card" },
        h("div", { className: "dsm-head" },
          h("div", null,
            h("h3", { className: "dsm-title" }, tx("左侧栏管理", "Left sidebar manager")),
            h("p", { className: "dsm-desc" },
              tx(
                "关闭某个入口后，它会收进左侧栏的「更多」菜单，不会消失。设置保存在本机，重启后仍然有效。",
                "Turn an entry off to move it into the sidebar's More menu instead of removing it. Settings are saved locally and persist across restarts."
              )
            )
          ),
          h("div", { className: "dsm-count" },
            tx(visibleCount + " 个显示 · " + hiddenCount + " 个收进更多", visibleCount + " shown · " + hiddenCount + " in More")
          )
        ),
        h("div", { className: "dsm-toolbar" },
          h("button", {
            type: "button",
            className: "dsm-btn",
            onClick: showAll,
            disabled: hiddenCount === 0,
          }, tx("全部显示", "Show all")),
          snap.saving ? h("span", { className: "dsm-note" }, tx("保存中…", "Saving…")) : null,
          snap.error ? h("span", { className: "dsm-error" },
            tx("本机设置文件写入失败，已暂存到浏览器存储：", "Local file save failed; kept in browser storage: ") + snap.error
          ) : null
        ),
        h("div", { className: "dsm-list" },
          panels.length === 0
            ? h("div", { className: "dsm-row" }, h("span", { className: "dsm-note" }, tx("暂无侧栏入口", "No sidebar entries")))
            : panels.map((panel) => {
                const fixed = panel.id === FIXED_ID;
                const shown = fixed || !snap.hidden.has(panel.id);
                return h("div", { className: "dsm-row", key: panel.id },
                  h("div", { className: "dsm-row-main" },
                    h("span", { className: "dsm-row-label" }, panel.label),
                    h("span", { className: "dsm-row-id" }, panel.id)
                  ),
                  fixed
                    ? h("span", { className: "dsm-fixed" }, tx("固定显示", "Fixed"))
                    : h("button", {
                        type: "button",
                        role: "switch",
                        className: "dsm-switch",
                        "aria-checked": shown ? "true" : "false",
                        "aria-label": (shown ? tx("隐藏 ", "Hide ") : tx("显示 ", "Show ")) + panel.label,
                        title: shown ? tx("点击收进更多", "Click to move into More") : tx("点击显示在侧栏", "Click to show on sidebar"),
                        onClick: () => toggleHidden(panel.id),
                      })
                );
              })
        ),
        h("div", { className: "dsm-note" },
          tx("修改会立即生效，无需重载页面。", "Changes apply immediately; no page reload is needed.")
        )
      );
    }
    //#endregion

    //#region More menu rows
    function SidebarMoreActions(props) {
      const snap = useStore();
      const entries = Array.isArray(props.entries) ? props.entries : [];
      const hiddenEntries = entries.filter((entry) => entry && typeof entry.id === "string" && snap.hidden.has(entry.id));
      if (hiddenEntries.length === 0) return null;

      const renderIcon = (entry) => {
        try {
          if (typeof props.renderFactorySlot === "function") {
            const icon = props.renderFactorySlot("sidebar.panel.icon", { id: entry.id, size: 16, active: entry.active === true });
            if (icon !== undefined && icon !== null) return icon;
          }
        } catch {}
        return null;
      };

      return h(React.Fragment, null, hiddenEntries.map((entry) =>
        h("div", { className: "dsm-more-row", key: entry.id },
          h("button", {
            type: "button",
            role: "menuitem",
            className: "dsm-more-open",
            onClick: () => {
              try { if (typeof props.onDismiss === "function") props.onDismiss(); } catch {}
              try { if (typeof props.onOpen === "function") props.onOpen(entry.id); } catch {}
            },
          },
            h("span", { className: "dsm-more-icon", "aria-hidden": "true" }, renderIcon(entry)),
            h("span", { className: "dsm-more-label" }, entry.label || entry.id),
            entry.active === true ? h("span", { className: "dsm-more-active", "aria-hidden": "true" }, "●") : null
          ),
          h("button", {
            type: "button",
            role: "menuitem",
            className: "dsm-more-pin",
            title: tx("移回侧栏", "Show on sidebar"),
            "aria-label": tx("移回侧栏：", "Show on sidebar: ") + (entry.label || entry.id),
            onClick: () => {
              try { if (typeof props.onPinnedChange === "function") props.onPinnedChange(entry.id, true); } catch {}
              try { toggleHidden(entry.id); } catch {}
              try { if (typeof props.onDismiss === "function") props.onDismiss(); } catch {}
            },
          }, tx("显示", "Show"))
        )
      ));
    }
    //#endregion

    const inject = ["slots"];

    function apply(ctx) {
      ensureCss();
      loadSettings();
      ctx.effect(() => startDomSync(ctx), "sidebar-manager: sidebar DOM sync");

      ctx.slots.inject("sidebar.panellist.actions", () =>
        ctx.slots.register({
          name: "sidebar.panellist.actions",
          id: "dsh-sidebar-manager",
          order: -10,
        }, SidebarMoreActions)
      );

      const renderConfig = (slotProps) =>
        slotProps && slotProps.view === "summary"
          ? h(Summary, { slots: ctx.slots })
          : h(ManagerPage, { slots: ctx.slots });

    }

    exports.apply = apply;
    exports.renderConfig = renderConfig;
    exports.inject = inject;
    
      return module.exports;
    }

    function createRight(require) {

    const React = require('react');
    const { useEffect, useState, useSyncExternalStore } = React;
    const h = React.createElement;

    const STORAGE_KEY = 'dsh-rightbar-manager.hidden';
    const ORDER_KEY = 'dsh-rightbar-manager.order';
    const STYLE_ID = 'dsh-rightbar-manager-style';
    const HIDE_STYLE_ID = 'dsh-rightbar-manager-hide';
    const MAX_ITEMS = 500;
    const DRAG_THRESHOLD = 6;
    const isZh = /^zh/i.test((typeof navigator !== 'undefined' && navigator.language) || '');
    const tx = (zh, en) => (isZh ? zh : en);

    function sanitizeList(value) {
      if (!Array.isArray(value)) return [];
      const result = [];
      const seen = new Set();
      for (const item of value) {
        if (typeof item !== 'string') continue;
        const id = item.trim();
        if (!id || id.length > 200 || seen.has(id)) continue;
        seen.add(id);
        result.push(id);
        if (result.length >= MAX_ITEMS) break;
      }
      return result;
    }

    function readCache(key) {
      try {
        const raw = window.localStorage.getItem(key);
        return raw ? sanitizeList(JSON.parse(raw)) : [];
      } catch (error) {
        return [];
      }
    }

    function writeCache(key, list) {
      try {
        window.localStorage.setItem(key, JSON.stringify(list));
      } catch (error) {
        // The host file stays authoritative when browser storage is unavailable.
      }
    }

    // ---- Shared state -------------------------------------------------------

    let state = {
      hidden: readCache(STORAGE_KEY),
      order: readCache(ORDER_KEY),
      loaded: false,
      saving: false,
      error: null,
    };
    const listeners = new Set();

    function emit() {
      for (const listener of [...listeners]) {
        try {
          listener();
        } catch (error) {
          console.error('rightbar-manager: listener failed', error);
        }
      }
    }

    function setState(patch) {
      state = { ...state, ...patch };
      syncAll();
      emit();
    }

    function subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    }

    function getSnapshot() {
      return state;
    }

    function useStore() {
      return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
    }

    // ---- Styles -------------------------------------------------------------

    const STATIC_CSS = [
      '.dsr-card{box-sizing:border-box;width:100%;max-width:760px;display:flex;flex-direction:column;gap:14px;color:var(--dsw-alias-label-primary,inherit);font:inherit;font-size:13px;line-height:1.5}',
      '.dsr-card *{box-sizing:border-box}',
      '.dsr-head{display:flex;flex-direction:column;gap:4px}',
      '.dsr-title{margin:0;font-size:15px;font-weight:600;color:var(--dsw-alias-label-primary,inherit)}',
      '.dsr-desc{margin:0;color:var(--dsw-alias-label-tertiary,#8a8f98);font-size:12px}',
      '.dsr-toolbar{display:flex;align-items:center;gap:10px;flex-wrap:wrap}',
      '.dsr-count{color:var(--dsw-alias-label-secondary,#666);font-size:12px}',
      '.dsr-btn{appearance:none;border:1px solid var(--dsw-alias-border-l3,rgba(127,127,127,.3));background:transparent;color:inherit;font:inherit;font-size:12px;padding:4px 10px;border-radius:8px;cursor:pointer}',
      '.dsr-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}',
      '.dsr-btn:disabled{opacity:.45;cursor:default}',
      '.dsr-list{display:flex;flex-direction:column;border:1px solid var(--dsw-alias-border-l3,rgba(127,127,127,.2));border-radius:12px;overflow:hidden;background:var(--dsw-alias-bg-layer-1,transparent)}',
      '.dsr-row{display:flex;align-items:center;gap:12px;padding:10px 14px;min-height:44px}',
      '.dsr-row + .dsr-row{border-top:1px solid var(--dsw-alias-border-l3,rgba(127,127,127,.16))}',
      '.dsr-row-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}',
      '.dsr-row-title{display:flex;align-items:center;gap:6px;min-width:0}',
      '.dsr-row-label{font-size:13px;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.dsr-row-id{font-size:11px;color:var(--dsw-alias-label-tertiary,#8a8f98);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.dsr-badge{flex:none;border-radius:5px;padding:0 5px;font-size:11px;line-height:17px;color:var(--dsw-alias-label-tertiary,#8a8f98);background:rgba(127,127,127,.12)}',
      '.dsr-badge-open{color:#2f9e6f;background:rgba(47,158,111,.14)}',
      '.dsr-switch{position:relative;flex:none;width:38px;height:22px;padding:0;border:0;border-radius:11px;background:rgba(127,127,127,.32);cursor:pointer;transition:background .15s ease}',
      '.dsr-switch[aria-checked="true"]{background:#2f9e6f}',
      '.dsr-knob{position:absolute;top:2px;left:2px;width:18px;height:18px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.25);transition:transform .15s ease;pointer-events:none}',
      '.dsr-switch[aria-checked="true"] .dsr-knob{transform:translateX(16px)}',
      '.dsr-note{color:var(--dsw-alias-label-tertiary,#8a8f98);font-size:12px}',
      '.dsr-error{color:#d9534f;font-size:12px}',
      '.dsr-btn:focus-visible,.dsr-switch:focus-visible,.dsr-more-open:focus-visible,.dsr-more-pin:focus-visible{outline:2px solid var(--dsw-alias-accent,#247bbf);outline-offset:2px}',
      '.dsr-more-row{display:flex;align-items:center;gap:4px;border-radius:8px}',
      '.dsr-more-row:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}',
      '.dsr-more-open{flex:1;min-width:0;display:flex;align-items:center;gap:8px;padding:8px 10px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary,inherit);font:inherit;font-size:13px;text-align:left;cursor:pointer}',
      '.dsr-more-icon{flex:none;display:inline-flex;width:16px;height:16px;align-items:center;justify-content:center;color:var(--dsw-alias-label-secondary,#666)}',
      '.dsr-more-label{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.dsr-more-pin{flex:none;margin-right:4px;border:0;border-radius:6px;padding:4px 8px;background:transparent;color:var(--dsw-alias-label-tertiary,#8a8f98);font:inherit;font-size:12px;cursor:pointer}',
      '.dsr-more-pin:hover{color:var(--dsw-alias-label-primary,inherit);background:rgba(127,127,127,.16)}',
      '[data-sidebar-right-guide]::after{order:200000}',
      '[data-sidebar-right-guide] [data-dsr-drag-handle]{position:relative;cursor:grab;user-select:none;-webkit-user-select:none}',
      '[data-sidebar-right-guide] [data-dsr-drag-handle]::before{content:"";position:absolute;left:9px;top:50%;width:6px;height:12px;transform:translateY(-50%);background-image:radial-gradient(currentColor 1px,transparent 1.4px);background-size:3px 4px;opacity:.32;pointer-events:none}',
      '[data-sidebar-right-guide] [data-dsr-drag-handle]:hover::before{opacity:.62}',
      '[data-sidebar-right-guide] [data-dsr-dragging]{cursor:grabbing!important;opacity:.55}',
      '[data-sidebar-right-guide] [data-dsr-dragging] [data-dsr-drag-handle]{cursor:grabbing!important}',
      '[data-sidebar-right-guide] [data-dsr-dragging] [data-dsr-drag-handle]::before{opacity:.8}',
    ].join('\n');

    function ensureStyles() {
      if (typeof document === 'undefined') return;
      if (!document.getElementById(STYLE_ID)) {
        const style = document.createElement('style');
        style.id = STYLE_ID;
        style.setAttribute('data-plugin', 'rightbar-manager');
        style.textContent = STATIC_CSS;
        document.head.appendChild(style);
      }
      if (!document.getElementById(HIDE_STYLE_ID)) {
        const style = document.createElement('style');
        style.id = HIDE_STYLE_ID;
        style.setAttribute('data-plugin', 'rightbar-manager');
        document.head.appendChild(style);
      }
    }

    function removeStyles() {
      for (const id of [STYLE_ID, HIDE_STYLE_ID]) {
        const style = document.getElementById(id);
        if (style && style.getAttribute('data-plugin') === 'rightbar-manager') style.remove();
      }
    }

    function kindOf(id) {
      const at = id.indexOf(':');
      return at > 0 ? id.slice(0, at) : '';
    }

    // Whole-kind hiding is only a pre-paint fallback; annotateGuide hides exact cells.
    function syncHideStyle(hidden) {
      if (typeof document === 'undefined') return;
      const style = document.getElementById(HIDE_STYLE_ID);
      if (!style) return;
      const hiddenSet = new Set(hidden);
      const entries = listEntries(registryRef);
      const byKind = new Map();
      for (const entry of entries) {
        if (!byKind.has(entry.kind)) byKind.set(entry.kind, []);
        byKind.get(entry.kind).push(entry);
      }
      const kinds = [];
      if (entries.length === 0) {
        for (const id of hidden) {
          const kind = kindOf(id);
          if (kind) kinds.push(kind);
        }
      } else {
        for (const [kind, group] of byKind) {
          if (group.every((entry) => hiddenSet.has(entry.id))) kinds.push(kind);
        }
      }
      style.textContent = [...new Set(kinds)]
        .map((kind) => {
          const entry = `[data-sidebar-right-guide-entry=${JSON.stringify(kind)}]`;
          return `[data-sidebar-right-guide] ${entry}{display:none!important}[data-sidebar-right-guide] *:has(> ${entry}){display:none!important}`;
        })
        .join('\n');
    }

    // ---- Host bridge --------------------------------------------------------

    function bridgeUrl() {
      return new URL('api/rightbar-manager/settings', document.baseURI).href;
    }

    async function postBridge(body) {
      const response = await fetch(bridgeUrl(), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15000),
      });
      let data;
      try {
        data = await response.json();
      } catch (error) {
        data = undefined;
      }
      if (!response.ok || !data || data.ok !== true) {
        throw new Error((data && typeof data.error === 'string' && data.error) || `HTTP ${response.status}`);
      }
      return data;
    }

    let saveSeq = 0;
    let saveQueue = Promise.resolve();

    async function loadSettings() {
      const seq = saveSeq;
      try {
        let data = await postBridge({});
        if (data.exists === false && (state.hidden.length > 0 || state.order.length > 0)) {
          data = await postBridge({ hidden: state.hidden, order: state.order });
        }
        if (seq !== saveSeq) return;
        const hidden = sanitizeList(data.hidden ?? state.hidden);
        const order = sanitizeList(data.order ?? state.order);
        writeCache(STORAGE_KEY, hidden);
        writeCache(ORDER_KEY, order);
        setState({ hidden, order, loaded: true, error: null });
      } catch (error) {
        if (seq !== saveSeq) return;
        setState({ loaded: true, error: String((error && error.message) || error) });
      }
    }

    function persist(patch) {
      const seq = ++saveSeq;
      setState({ ...patch, saving: true, error: null });
      const run = async () => {
        try {
          const data = await postBridge(patch);
          if (seq !== saveSeq) return;
          const hidden = sanitizeList(data.hidden ?? state.hidden);
          const order = sanitizeList(data.order ?? state.order);
          writeCache(STORAGE_KEY, hidden);
          writeCache(ORDER_KEY, order);
          setState({ hidden, order, saving: false, error: null });
        } catch (error) {
          if (seq !== saveSeq) return;
          setState({ saving: false, error: String((error && error.message) || error) });
        }
      };
      saveQueue = saveQueue.then(run, run);
      return saveQueue;
    }

    function saveHidden(next) {
      const hidden = sanitizeList(next);
      writeCache(STORAGE_KEY, hidden);
      return persist({ hidden });
    }

    function saveOrder(next) {
      const order = sanitizeList(next);
      writeCache(ORDER_KEY, order);
      return persist({ order });
    }

    // ---- Guide entries ------------------------------------------------------

    let registryRef = null;
    let controllerRef = null;

    function readTitle(box) {
      try {
        const value = box.title();
        return typeof value === 'string' && value ? value : box.kind;
      } catch (error) {
        return box.kind;
      }
    }

    function listEntries(registry) {
      if (!registry || typeof registry.guide !== 'function') return [];
      let boxes = [];
      try {
        boxes = registry.guide() || [];
      } catch (error) {
        console.error('rightbar-manager: cannot read guide entries', error);
        return [];
      }
      const seen = new Set();
      const result = [];
      for (const box of boxes) {
        if (!box || typeof box.kind !== 'string' || typeof box.id !== 'string') continue;
        const id = `${box.kind}:${box.id}`;
        if (seen.has(id)) continue;
        seen.add(id);
        result.push({ id, kind: box.kind, title: readTitle(box), providerId: box.providerId });
      }
      return result;
    }

    // Saved ids come first in the user's order; new or unknown entries keep registry order.
    function orderEntries(entries, savedOrder) {
      const byId = new Map(entries.map((entry) => [entry.id, entry]));
      const seen = new Set();
      const result = [];
      for (const id of savedOrder) {
        const entry = byId.get(id);
        if (!entry || seen.has(id)) continue;
        seen.add(id);
        result.push(entry);
      }
      for (const entry of entries) {
        if (seen.has(entry.id)) continue;
        seen.add(entry.id);
        result.push(entry);
      }
      return result;
    }

    let titleCollator;
    try {
      titleCollator = new Intl.Collator('zh-Hans-CN-u-co-pinyin', { sensitivity: 'base', numeric: true });
    } catch (error) {
      titleCollator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });
    }

    function compareEntries(a, b) {
      const byTitle = titleCollator.compare(a.title, b.title);
      if (byTitle !== 0) return byTitle;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    }

    function openedKindsOf(controller) {
      try {
        const tabs = controller?.openTabs?.getSnapshot?.() || [];
        return new Set(tabs.map((tab) => tab && tab.kind).filter((kind) => typeof kind === 'string'));
      } catch (error) {
        return new Set();
      }
    }

    // ---- Guide ordering and drag-to-reorder --------------------------------

    let previewOrder = null;
    let dragState = null;
    let suppressClickUntil = 0;
    let annotateFrame = 0;

    function effectiveEntries() {
      return orderEntries(listEntries(registryRef), state.order);
    }

    function annotateGuide() {
      if (typeof document === 'undefined') return;
      const entries = listEntries(registryRef);
      if (entries.length === 0) return;
      const activeOrder = previewOrder ?? state.order;
      const ranked = orderEntries(entries, activeOrder);
      const rank = new Map(ranked.map((entry, index) => [entry.id, index]));
      const hiddenSet = new Set(state.hidden);
      const officialByKind = new Map();
      for (const entry of entries) {
        if (!officialByKind.has(entry.kind)) officialByKind.set(entry.kind, []);
        officialByKind.get(entry.kind).push(entry);
      }
      const guides = document.querySelectorAll('[data-sidebar-right-guide]');
      for (const guide of guides) {
        for (const child of [...guide.children]) {
          if (child.hasAttribute('data-dsr-cell')) {
            child.removeAttribute('data-dsr-cell');
            child.style.removeProperty('order');
            child.style.removeProperty('display');
          }
        }
        const kindCounts = new Map();
        const buttons = [...guide.querySelectorAll('[data-sidebar-right-guide-entry]')];
        for (const button of buttons) {
          const kind = button.getAttribute('data-sidebar-right-guide-entry');
          const list = officialByKind.get(kind) || [];
          const occurrence = kindCounts.get(kind) || 0;
          kindCounts.set(kind, occurrence + 1);
          const entry = list.length === 1 ? list[0] : list[Math.min(occurrence, list.length - 1)];
          if (!entry) continue;
          let cell = button;
          while (cell.parentElement && cell.parentElement !== guide) cell = cell.parentElement;
          if (cell === guide) continue;
          cell.setAttribute('data-dsr-cell', '');
          cell.setAttribute('data-dsr-entry-id', entry.id);
          cell.style.order = String((rank.get(entry.id) ?? 0) + 1);
          if (hiddenSet.has(entry.id)) cell.style.display = 'none';
          button.setAttribute('data-dsr-entry-id', entry.id);
          button.setAttribute('data-dsr-drag-handle', '');
        }
        let decorationIndex = 0;
        for (const child of [...guide.children]) {
          if (child.hasAttribute('data-dsr-cell')) continue;
          child.style.order = decorationIndex === 0 ? '0' : '100000';
          decorationIndex += 1;
        }
      }
    }

    function syncAll() {
      syncHideStyle(state.hidden);
      annotateGuide();
    }

    function scheduleAnnotate() {
      if (annotateFrame) return;
      if (typeof requestAnimationFrame !== 'function') {
        annotateGuide();
        return;
      }
      annotateFrame = requestAnimationFrame(() => {
        annotateFrame = 0;
        annotateGuide();
      });
    }

    function visibleCellIds(guide) {
      return [...guide.querySelectorAll('[data-dsr-cell]')]
        .filter((cell) => cell.style.display !== 'none' && cell.getBoundingClientRect().height > 0)
        .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
        .map((cell) => cell.getAttribute('data-dsr-entry-id'))
        .filter(Boolean);
    }

    // Put the new visible sequence into the visible slots of the full order; hidden entries stay put.
    function weaveVisibleOrder(visibleIds) {
      const base = effectiveEntries().map((entry) => entry.id);
      const slots = new Set(visibleIds);
      let index = 0;
      return base.map((id) => (slots.has(id) ? visibleIds[index++] : id));
    }

    function finishDrag(commit) {
      const drag = dragState;
      if (!drag) return;
      dragState = null;
      try {
        if (drag.button.hasPointerCapture?.(drag.pointerId)) drag.button.releasePointerCapture(drag.pointerId);
      } catch (error) {
        // Capture may already be gone.
      }
      drag.cell.removeAttribute('data-dsr-dragging');
      drag.guide.removeAttribute('data-dsr-drag-handle-active');
      const next = commit && drag.active ? previewOrder : null;
      previewOrder = null;
      if (drag.active) {
        suppressClickUntil = Date.now() + 350;
        const current = effectiveEntries().map((entry) => entry.id);
        if (next && next.join('\u0000') !== current.join('\u0000')) {
          void saveOrder(next);
          return;
        }
      }
      annotateGuide();
    }

    function installDrag() {
      if (typeof document === 'undefined') return () => {};

      const onPointerDown = (event) => {
        if (event.button !== 0 || event.isPrimary === false || dragState) return;
        const target = event.target;
        const button = target && typeof target.closest === 'function' ? target.closest('[data-sidebar-right-guide] [data-dsr-drag-handle]') : null;
        if (!button) return;
        const guide = button.closest('[data-sidebar-right-guide]');
        const cell = button.closest('[data-dsr-cell]');
        const id = button.getAttribute('data-dsr-entry-id');
        if (!guide || !cell || !id) return;
        dragState = {
          pointerId: event.pointerId,
          id,
          startX: event.clientX,
          startY: event.clientY,
          active: false,
          button,
          cell,
          guide,
          lastKey: '',
        };
        try {
          button.setPointerCapture(event.pointerId);
        } catch (error) {
          // Window listeners still receive the move and release.
        }
      };

      const onPointerMove = (event) => {
        const drag = dragState;
        if (!drag || event.pointerId !== drag.pointerId) return;
        if (!drag.active) {
          if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < DRAG_THRESHOLD) return;
          drag.active = true;
          drag.cell.setAttribute('data-dsr-dragging', '');
        }
        if (event.cancelable) event.preventDefault();
        const guide = drag.guide;
        const bounds = guide.getBoundingClientRect();
        if (event.clientY < bounds.top + 36) guide.scrollTop -= 14;
        else if (event.clientY > bounds.bottom - 36) guide.scrollTop += 14;
        const others = [...guide.querySelectorAll('[data-dsr-cell]')]
          .filter((cell) => cell !== drag.cell && cell.style.display !== 'none' && cell.getBoundingClientRect().height > 0)
          .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
        let insertAt = others.length;
        for (let index = 0; index < others.length; index += 1) {
          const rect = others[index].getBoundingClientRect();
          if (event.clientY < rect.top + rect.height / 2) {
            insertAt = index;
            break;
          }
        }
        const visibleIds = others.map((cell) => cell.getAttribute('data-dsr-entry-id')).filter(Boolean);
        visibleIds.splice(insertAt, 0, drag.id);
        const key = visibleIds.join('\u0000');
        if (key === drag.lastKey) return;
        drag.lastKey = key;
        previewOrder = weaveVisibleOrder(visibleIds);
        annotateGuide();
      };

      const onPointerUp = (event) => {
        const drag = dragState;
        if (!drag || event.pointerId !== drag.pointerId) return;
        if (drag.active && event.cancelable) event.preventDefault();
        finishDrag(true);
      };

      const onPointerCancel = (event) => {
        const drag = dragState;
        if (!drag || event.pointerId !== drag.pointerId) return;
        finishDrag(false);
      };

      const onBlur = () => {
        if (dragState) finishDrag(false);
      };

      const onClick = (event) => {
        if (Date.now() > suppressClickUntil) return;
        const target = event.target;
        if (!target || typeof target.closest !== 'function' || !target.closest('[data-sidebar-right-guide]')) return;
        event.preventDefault();
        event.stopPropagation();
        if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
      };

      document.addEventListener('pointerdown', onPointerDown, true);
      window.addEventListener('pointermove', onPointerMove, true);
      window.addEventListener('pointerup', onPointerUp, true);
      window.addEventListener('pointercancel', onPointerCancel, true);
      window.addEventListener('blur', onBlur);
      document.addEventListener('click', onClick, true);
      return () => {
        if (dragState) finishDrag(false);
        document.removeEventListener('pointerdown', onPointerDown, true);
        window.removeEventListener('pointermove', onPointerMove, true);
        window.removeEventListener('pointerup', onPointerUp, true);
        window.removeEventListener('pointercancel', onPointerCancel, true);
        window.removeEventListener('blur', onBlur);
        document.removeEventListener('click', onClick, true);
      };
    }

    // ---- Plugin settings card ----------------------------------------------

    function Manager({ registry, view }) {
      const snapshot = useStore();
      const [entries, setEntries] = useState(() => listEntries(registry));
      const [openedKinds, setOpenedKinds] = useState(() => openedKindsOf(controllerRef));

      useEffect(() => {
        const refresh = () => setEntries(listEntries(registry));
        refresh();
        let unsubscribe;
        try {
          if (registry && typeof registry.subscribe === 'function') unsubscribe = registry.subscribe(refresh);
        } catch (error) {
          console.error('rightbar-manager: cannot subscribe to guide entries', error);
        }
        return () => {
          try {
            if (typeof unsubscribe === 'function') unsubscribe();
          } catch (error) {
            // Ignore teardown races while the plugin is reloading.
          }
        };
      }, [registry]);

      useEffect(() => {
        const refresh = () => setOpenedKinds(openedKindsOf(controllerRef));
        refresh();
        let unsubscribe;
        try {
          unsubscribe = controllerRef?.openTabs?.subscribe?.(refresh);
        } catch (error) {
          // Sorting falls back to the visible/hidden groups when tab inventory is unavailable.
        }
        return () => {
          try {
            if (typeof unsubscribe === 'function') unsubscribe();
          } catch (error) {
            // Ignore teardown races while the plugin is reloading.
          }
        };
      }, []);

      const hiddenSet = new Set(snapshot.hidden);
      const hiddenCount = entries.filter((entry) => hiddenSet.has(entry.id)).length;
      const shownCount = entries.length - hiddenCount;
      const openedCount = entries.filter((entry) => openedKinds.has(entry.kind)).length;

      if (view === 'summary') {
        return h(
          'span',
          { className: 'dsr-note' },
          tx(
            `右侧栏入口：${openedCount} 个打开中 · ${shownCount} 个显示 · ${hiddenCount} 个收进更多`,
            `Right sidebar entries: ${openedCount} open · ${shownCount} shown · ${hiddenCount} in More`,
          ),
        );
      }

      const error = snapshot.error
        ? tx(
            `保存服务暂不可用，修改只暂存在浏览器里：${snapshot.error}`,
            `Settings service unavailable; changes are kept in this browser only: ${snapshot.error}`,
          )
        : null;

      const rows = entries
        .map((entry) => {
          const opened = openedKinds.has(entry.kind);
          const visible = !hiddenSet.has(entry.id);
          return { entry, opened, visible, group: opened ? 0 : visible ? 1 : 2 };
        })
        .sort((a, b) => a.group - b.group || compareEntries(a.entry, b.entry));

      return h(
        'div',
        { className: 'dsr-card', 'data-rightbar-manager': '' },
        h(
          'div',
          { className: 'dsr-head' },
          h('div', { className: 'dsr-title' }, tx('右侧栏入口管理', 'Right sidebar entries')),
          h(
            'div',
            { className: 'dsr-desc' },
            tx(
              '自动识别 DSH 内置与已安装插件提供的右侧栏工具。打开中的排最前，其余按名称首字母排序；在右侧栏引导页按住卡片拖动即可调整全部对话的显示顺序。关掉的会收进「更多工具」。',
              'Tools offered by DSH and its installed plugins are discovered automatically. Open ones come first, then alphabetical order; drag cards on the right sidebar guide to reorder them for every conversation. Hidden ones move into More tools.',
            ),
          ),
        ),
        h(
          'div',
          { className: 'dsr-toolbar' },
          h(
            'span',
            { className: 'dsr-count' },
            tx(
              `${openedCount} 个打开中 · ${shownCount} 个显示 · ${hiddenCount} 个收进更多`,
              `${openedCount} open · ${shownCount} shown · ${hiddenCount} in More`,
            ),
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'dsr-btn',
              disabled: snapshot.hidden.length === 0,
              onClick: () => {
                void saveHidden([]);
              },
            },
            tx('全部显示', 'Show all'),
          ),
          snapshot.saving ? h('span', { className: 'dsr-note' }, tx('保存中…', 'Saving…')) : null,
        ),
        error ? h('div', { className: 'dsr-error', role: 'alert' }, error) : null,
        entries.length === 0
          ? h('div', { className: 'dsr-note' }, tx('还没有插件向右侧栏提供工具入口。', 'No plugin offers right sidebar tool entries yet.'))
          : h(
              'div',
              { className: 'dsr-list' },
              rows.map(({ entry, opened, visible }) => {
                const label = tx(visible ? `隐藏 ${entry.title}` : `显示 ${entry.title}`, visible ? `Hide ${entry.title}` : `Show ${entry.title}`);
                return h(
                  'div',
                  { key: entry.id, className: 'dsr-row', 'data-open': opened ? 'true' : undefined },
                  h(
                    'div',
                    { className: 'dsr-row-main' },
                    h(
                      'div',
                      { className: 'dsr-row-title' },
                      h('span', { className: 'dsr-row-label' }, entry.title),
                      opened ? h('span', { className: 'dsr-badge dsr-badge-open' }, tx('已打开', 'Open')) : null,
                      !visible ? h('span', { className: 'dsr-badge' }, tx('已收起', 'In More')) : null,
                    ),
                    h('div', { className: 'dsr-row-id' }, entry.id),
                  ),
                  h(
                    'button',
                    {
                      type: 'button',
                      role: 'switch',
                      className: 'dsr-switch',
                      'aria-checked': visible,
                      'aria-label': label,
                      title: label,
                      onClick: () => {
                        void saveHidden(visible ? [...state.hidden, entry.id] : state.hidden.filter((id) => id !== entry.id));
                      },
                    },
                    h('span', { className: 'dsr-knob' }),
                  ),
                );
              }),
            ),
        h('div', { className: 'dsr-note' }, tx('开关和排序修改都会立即生效，无需重载页面。', 'Visibility and order changes apply immediately, no reload needed.')),
      );
    }

    // ---- Rows inside the official More tools menu ---------------------------

    function GuideMoreActions({ entries, registry, onOpen, onPinnedChange, onDismiss }) {
      const snapshot = useStore();
      const hiddenSet = new Set(snapshot.hidden);
      const hiddenEntries = (entries || []).filter((entry) => hiddenSet.has(entry.id));
      if (hiddenEntries.length === 0) return null;

      const boxes = new Map();
      try {
        for (const box of registry?.guide?.() || []) boxes.set(`${box.kind}:${box.id}`, box);
      } catch (error) {
        // Labels still come from the official menu; icons are optional.
      }

      return h(
        React.Fragment,
        null,
        hiddenEntries.map((entry) => {
          const box = boxes.get(entry.id);
          const Icon = box && box.icon;
          return h(
            'div',
            { key: entry.id, className: 'dsr-more-row' },
            h(
              'button',
              {
                type: 'button',
                role: 'menuitem',
                className: 'dsr-more-open',
                title: tx(`打开 ${entry.label}`, `Open ${entry.label}`),
                onClick: () => {
                  try {
                    onDismiss?.();
                  } catch (error) {
                    // Closing the menu is best effort.
                  }
                  try {
                    onOpen?.(entry.id);
                  } catch (error) {
                    console.error('rightbar-manager: cannot open entry', error);
                  }
                },
              },
              h(
                'span',
                { className: 'dsr-more-icon' },
                Icon
                  ? h(Icon, { size: 16 })
                  : h(
                      'svg',
                      { viewBox: '0 0 24 24', width: 16, height: 16, fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
                      h('rect', { x: 4, y: 4, width: 16, height: 16, rx: 4 }),
                      h('path', { d: 'M9 12h6' }),
                    ),
              ),
              h('span', { className: 'dsr-more-label' }, entry.label),
            ),
            h(
              'button',
              {
                type: 'button',
                role: 'menuitem',
                className: 'dsr-more-pin',
                title: tx('移回右侧栏引导页', 'Show again on the right sidebar guide'),
                onClick: (event) => {
                  event.stopPropagation();
                  try {
                    onPinnedChange?.(entry.id, true);
                  } catch (error) {
                    // Pinning is in-memory in the host; persistence is ours.
                  }
                  void saveHidden(state.hidden.filter((id) => id !== entry.id));
                  try {
                    onDismiss?.();
                  } catch (error) {
                    // Closing the menu is best effort.
                  }
                },
              },
              tx('显示', 'Show'),
            ),
          );
        }),
      );
    }

    // ---- Wiring -------------------------------------------------------------

    function renderConfig(slotProps) {
      return h(Manager, { registry: registryRef, view: slotProps && slotProps.view });
    }

    function isGuideMutation(records) {
      for (const record of records) {
        const target = record.target;
        if (target && target.nodeType === 1 && typeof target.closest === 'function' && target.closest('[data-sidebar-right-guide]')) return true;
        for (const node of record.addedNodes || []) {
          if (node.nodeType !== 1) continue;
          if (typeof node.matches === 'function' && node.matches('[data-sidebar-right-guide]')) return true;
          if (typeof node.querySelector === 'function' && node.querySelector('[data-sidebar-right-guide]')) return true;
        }
      }
      return false;
    }

    return {
      renderConfig,
      inject: ['slots', 'sidebarRightTabs', 'sidebarRight'],
      apply(ctx) {
        const registry = ctx.sidebarRightTabs;
        registryRef = registry;
        controllerRef = ctx.sidebarRight || null;

        ctx.effect(() => {
          ensureStyles();
          syncAll();
          const uninstallDrag = installDrag();
          let observer;
          if (typeof MutationObserver === 'function' && document.body) {
            observer = new MutationObserver((records) => {
              if (isGuideMutation(records)) scheduleAnnotate();
            });
            observer.observe(document.body, { childList: true, subtree: true });
          }
          const onStorage = (event) => {
            if (event.key === STORAGE_KEY) setState({ hidden: readCache(STORAGE_KEY) });
            else if (event.key === ORDER_KEY) setState({ order: readCache(ORDER_KEY) });
          };
          window.addEventListener('storage', onStorage);
          return () => {
            window.removeEventListener('storage', onStorage);
            if (observer) observer.disconnect();
            if (annotateFrame && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(annotateFrame);
            annotateFrame = 0;
            previewOrder = null;
            uninstallDrag();
            removeStyles();
          };
        }, 'rightbar-manager: styles and guide ordering');

        void loadSettings();

        const MoreActions = (props) => h(GuideMoreActions, Object.assign({}, props, { registry }));
        ctx.slots.inject('sidebar.right.tab.guide.actions', () =>
          ctx.slots.register({ name: 'sidebar.right.tab.guide.actions', id: 'rightbar-manager', order: -10 }, MoreActions),
        );
      },
    };
    }

    const React = require('react');
    const h = React.createElement;
    const left = createLeft(require);
    const right = createRight(require);

    const renderConfig = (slotProps) => {
      const view = slotProps && slotProps.view === 'summary' ? 'summary' : 'detail';
      return h(
        'div',
        { className: 'dsh-sidebar-manager-config', style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
        left.renderConfig ? left.renderConfig({ view }) : null,
        right.renderConfig ? right.renderConfig({ view }) : null,
      );
    };

    return {
      inject: Array.from(new Set([...(left.inject || []), ...(right.inject || [])])),
      apply(ctx) {
        const disposers = [];
        const disposeLeft = left.apply(ctx);
        const disposeRight = right.apply(ctx);
        if (typeof disposeLeft === 'function') disposers.push(disposeLeft);
        if (typeof disposeRight === 'function') disposers.push(disposeRight);

        ctx.slots.inject('plugins.row.config', () =>
          ctx.slots.register({ name: 'plugins.row.config', key: 'dsh-sidebar-manager#sidebar-manager' }, renderConfig),
        );
        ctx.slots.inject('plugins.bundle.config', () =>
          ctx.slots.register({ name: 'plugins.bundle.config', key: 'dsh-sidebar-manager' }, renderConfig),
        );

        return () => {
          for (const dispose of disposers) {
            try { dispose(); } catch {}
          }
        };
      },
    };
  },
});
