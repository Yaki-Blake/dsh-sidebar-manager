window.__ModuleLoader__.load({
  id: "dsh-sidebar-manager",
  factory: (require) => {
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
        tx("侧边栏入口：", "Sidebar entries: "),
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
            h("h3", { className: "dsm-title" }, tx("侧边栏入口管理", "Sidebar entries")),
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

      ctx.slots.inject("plugins.row.config", () =>
        ctx.slots.register({
          name: "plugins.row.config",
          key: "dsh-sidebar-manager#sidebar-manager",
        }, renderConfig)
      );

      ctx.slots.inject("plugins.bundle.config", () =>
        ctx.slots.register({
          name: "plugins.bundle.config",
          key: "dsh-sidebar-manager",
        }, renderConfig)
      );
    }

    exports.apply = apply;
    exports.inject = inject;
    return module.exports;
  },
});