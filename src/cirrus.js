import { invoke } from "@tauri-apps/api/core";
import { getVersion } from "@tauri-apps/api/app";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import "./cirrus.css";

const $ = (selector) => document.querySelector(selector);
const desktop = getCurrentWindow();
const viewport = $("#viewport");
const address = $("#address");
const status = $("#status");
const preferences = $("#preferences");
getVersion().then((version) => {
  $("#app-version").textContent = version;
}).catch(() => {
  $("#app-version").textContent = "Unavailable";
});
$("#open-updates").addEventListener("click", async () => {
  $("#update-status").textContent = "";
  try {
    await invoke("open_updates");
  } catch (error) {
    $("#update-status").textContent = String(error);
  }
});
const tabs = new Map();
const closedTabs = [];
let active;
let nextId = 0;
let operations = Promise.resolve();

function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
}

const layoutDefaults = { side: "right", width: "184", density: "standard", accent: "theme", zoom: "1", brand: true };
let layout = { ...layoutDefaults, ...read("cirrus-layout", {}) };
const layoutInputs = {
  side: $("#rail-side"), width: $("#rail-width"), density: $("#density"),
  accent: $("#accent"), zoom: $("#page-zoom"), brand: $("#home-brand"),
};
let shield = read("cirrus-shield", { enabled: true, exceptions: [] });
let shieldAvailable = false;
let shieldError = false;

function applyLayout() {
  for (const [key, input] of Object.entries(layoutInputs)) {
    if (key === "brand") input.checked = layout.brand;
    else input.value = layout[key];
  }
  const root = document.documentElement;
  root.dataset.side = layout.side;
  root.dataset.density = layout.density;
  root.dataset.accent = layout.accent;
  root.dataset.brand = layout.brand ? "on" : "off";
  root.style.setProperty("--rail-width", `${Number(layoutInputs.width.value)}px`);
}

function saveLayout() {
  applyLayout();
  localStorage.setItem("cirrus-layout", JSON.stringify(layout));
  const tab = active;
  if (tab?.hasView) run(() => setPageZoom(tab));
}

for (const [key, input] of Object.entries(layoutInputs)) {
  input.addEventListener("change", () => {
    layout[key] = key === "brand" ? input.checked : input.value;
    saveLayout();
  });
}
$("#reset-layout").onclick = () => {
  layout = { ...layoutDefaults };
  saveLayout();
};
applyLayout();

let bookmarks = read("cirrus-bookmarks", []);
let history = read("cirrus-history", []);
const remember = $("#remember");
remember.checked = read("cirrus-remember", false);
const onlineSearch = $("#online-search");
onlineSearch.checked = read("cirrus-online-search", true);
const themeInputs = [...document.querySelectorAll('input[name="theme"]')];

function applyTheme(theme) {
  const choice = themeInputs.find((input) => input.value === theme) ?? themeInputs[1];
  document.documentElement.dataset.theme = choice.value;
  choice.checked = true;
}

applyTheme(read("cirrus-theme", "warm"));
for (const input of themeInputs) {
  input.addEventListener("change", () => {
    applyTheme(input.value);
    localStorage.setItem("cirrus-theme", JSON.stringify(input.value));
  });
}

const sidebar = $("#tab-sidebar");
const sidebarButton = $("#toggle-tabs");

function setSidebar(visible) {
  sidebar.hidden = !visible;
  sidebarButton.setAttribute("aria-expanded", String(visible));
  const label = visible ? "Hide tabs" : "Show tabs";
  sidebarButton.setAttribute("aria-label", label);
  sidebarButton.title = `${label} (Ctrl+Shift+S)`;
}

setSidebar(read("cirrus-tabs-visible", true));
function toggleSidebar() {
  setSidebar(sidebar.hidden);
  localStorage.setItem("cirrus-tabs-visible", JSON.stringify(!sidebar.hidden));
}
sidebarButton.addEventListener("click", toggleSidebar);

function bounds() {
  const { x, y, width, height } = viewport.getBoundingClientRect();
  return { x, y, width, height };
}

function command(tab, action, args = {}) {
  return invoke("tab", { id: tab.id, action: { action, ...args } });
}

function setPageZoom(tab) {
  return command(tab, "zoom", { scale: Number(layout.zoom) });
}

function shieldSite() {
  return website(active?.url)?.hostname;
}

function renderShield() {
  const host = shieldSite();
  const bypass = Boolean(host && shield.exceptions.includes(host));
  $("#shield-enabled").checked = shield.enabled;
  $("#shield-enabled").disabled = !shieldAvailable;
  $("#shield-site").checked = bypass;
  $("#shield-site").disabled = !host || !shieldAvailable || !shield.enabled;
  $("#shield-host").textContent = host ?? "this site";
  $("#site-protection").setAttribute("aria-pressed", String(shieldAvailable && (!shield.enabled || bypass)));
}

async function syncShield() {
  shieldAvailable = await invoke("shield_settings", { rules: shield });
  localStorage.setItem("cirrus-shield", JSON.stringify(shield));
  renderShield();
  await updateShieldStatus();
}

async function updateShieldStatus() {
  if (!shieldAvailable) {
    $("#shield-status").textContent = "Network blocking is currently available on Windows.";
    return;
  }
  const count = await invoke("shield_count");
  $("#shield-status").textContent = shieldError
    ? "Protection could not start in at least one tab."
    : `${count.toLocaleString()} requests blocked this session.`;
}

$("#shield-enabled").onchange = () => {
  const enabled = $("#shield-enabled").checked;
  run(async () => {
    shield.enabled = enabled;
    await syncShield();
  });
};
$("#shield-site").onchange = () => {
  const host = shieldSite();
  if (!host) return;
  const allowed = $("#shield-site").checked;
  run(async () => {
    shield.exceptions = shield.exceptions.filter((entry) => entry !== host);
    if (allowed) shield.exceptions.push(host);
    await syncShield();
  });
};

function run(task) {
  operations = operations.then(task).catch((error) => { status.textContent = String(error); });
}

function website(input) {
  try {
    const url = new URL(input);
    return ["http:", "https:"].includes(url.protocol) && url.hostname ? url : null;
  } catch { return null; }
}

function destination(input) {
  if (/^https?:\/\//i.test(input)) return website(input);
  if (/^(localhost|(?:[\w-]+\.)+[\w-]+)(?::\d+)?(?:[/?#]\S*)?$/i.test(input)) {
    return website(`https://${input}`);
  }
  return null;
}

function button(text, label, action) {
  const element = document.createElement("button");
  element.type = "button";
  element.textContent = text;
  element.setAttribute("aria-label", label);
  element.addEventListener("click", action);
  return element;
}

function renderTabs() {
  $("#tabs").replaceChildren(...Array.from(tabs.values(), (tab) => {
    const row = document.createElement("li");
    const select = button(tab.title, `Switch to ${tab.title}`, () => run(() => activate(tab)));
    if (tab.suspended) select.title = "Unloaded tab";
    if (tab === active) select.setAttribute("aria-current", "page");
    row.append(select, button("×", `Close ${tab.title}`, () => closeTab(tab)));
    return row;
  }));
}

function renderPage() {
  renderTabs();
  address.value = active.url ?? active.query ?? "";
  $("#home").hidden = Boolean(active.page || active.query);
  $("#search").hidden = !active.query || active.page;
  for (const id of ["back", "forward", "reload", "bookmark"]) $("#" + id).disabled = !active.page;
  renderBookmarks();
  renderSearch(active);
  renderShield();
}

async function activate(tab) {
  if (!tabs.has(tab.id)) return;
  if (active?.page && active !== tab) await command(active, "hide");
  status.textContent = "";
  active = tab;
  renderPage();
  if (tab.suspended) {
    await navigate(tab, website(tab.url));
    tab.suspended = false;
    renderTabs();
  } else if (tab.page) {
    await command(tab, "show", { bounds: bounds() });
    await setPageZoom(tab);
  }
}

async function newTab(url = null) {
  const tab = { id: ++nextId, title: "New Tab", page: false };
  tabs.set(tab.id, tab);
  await activate(tab);
  if (url) await navigate(tab, url);
  else address.focus();
}

function closeTab(tab) {
  run(async () => {
    if (!tabs.has(tab.id)) return;
    const siblings = [...tabs.values()];
    if (tab.hasView) await command(tab, "close");
    if (website(tab.url)) {
      closedTabs.push(tab.url);
      if (closedTabs.length > 12) closedTabs.shift();
    }
    tabs.delete(tab.id);
    if (active !== tab) return renderTabs();
    active = null;
    const replacement = siblings[siblings.indexOf(tab) + 1] ?? siblings[siblings.indexOf(tab) - 1];
    if (replacement) await activate(replacement);
    else await newTab();
  });
}

function record(url) {
  if (!remember.checked || !website(url)) return;
  history = [url, ...history.filter((entry) => entry !== url)].slice(0, 500);
  localStorage.setItem("cirrus-history", JSON.stringify(history));
}

async function navigate(tab, url) {
  if (!url || !tabs.has(tab.id) || tab !== active) return;
  await command(tab, "navigate", { url: url.href, bounds: bounds() });
  Object.assign(tab, { hasView: true, page: true, url: url.href, title: url.hostname, query: null });
  await setPageZoom(tab);
  renderPage();
}

function result(title, url, description) {
  const item = document.createElement("li");
  const parsed = website(url);
  if (!parsed) return item;
  item.append(button(title, title, () => {
    const tab = active;
    run(() => navigate(tab, parsed));
  }));
  if (description) {
    const detail = document.createElement("p");
    detail.textContent = description;
    item.append(detail);
  }
  return item;
}

function renderBookmarks() {
  $("#bookmarks").replaceChildren(...bookmarks.map((url) => {
    const item = result(website(url)?.hostname ?? url, url);
    item.append(button("×", `Remove bookmark for ${url}`, () => saveBookmark(url, false)));
    return item;
  }));
  $("#empty-bookmarks").hidden = bookmarks.length > 0;
  $("#bookmark").setAttribute("aria-pressed", String(bookmarks.includes(active.url)));
}

function saveBookmark(url, add) {
  bookmarks = add ? [...new Set([...bookmarks, url])] : bookmarks.filter((item) => item !== url);
  localStorage.setItem("cirrus-bookmarks", JSON.stringify(bookmarks));
  renderBookmarks();
}

function renderSearch(tab) {
  if (!tab.query || tab.page) return;
  $("#query").textContent = tab.query;
  const matches = [...new Set([...bookmarks, ...history])]
    .filter((url) => url.toLowerCase().includes(tab.query.toLowerCase()));
  $("#local-results").replaceChildren(...matches.map((url) => result(url, url)));
  $("#local-status").textContent = matches.length ? "" : "No matching bookmarks or history.";
  $("#web-section").hidden = !tab.web;
  $("#web-status").textContent = tab.web?.status ?? "";
  $("#open-brave").hidden = !tab.web?.fallback;
  $("#web-results").replaceChildren(...(tab.web?.results ?? []).flatMap((entry) => {
    const url = website(entry.url);
    if (!url) return [];
    const item = result(entry.title || url.hostname, url.href, entry.description);
    const domain = document.createElement("small");
    domain.textContent = url.hostname;
    item.prepend(domain);
    return [item];
  }));
}

async function search(tab, query) {
  if (tab !== active) return;
  if (tab.page) await command(tab, "hide");
  const pairedTab = tabs.get(tab.localTabId);
  const localTab = pairedTab?.query ? pairedTab : tab;
  const web = onlineSearch.checked ? { status: "Searching the web…" } : null;
  Object.assign(localTab, { page: false, url: null, title: `Cirrus Search · ${query}`, query, localTabId: null, web });
  await activate(localTab);
  if (!web) return;
  void loadWebResults(localTab, web, query);
}

async function loadWebResults(tab, web, query) {
  try {
    const results = await invoke("search_web", { query });
    if (tab.web !== web || tab.query !== query) return;
    if (results === null) {
      Object.assign(web, { status: "Web results are available on Brave Search.", fallback: true });
      if (active === tab && onlineSearch.checked) {
        run(() => {
          if (active === tab && tab.web === web && tab.query === query && onlineSearch.checked) {
            return openBrave(tab);
          }
        });
      }
    } else {
      Object.assign(web, { results, status: results.length ? "" : "No web results found." });
    }
  } catch (error) {
    Object.assign(web, { fallback: true, status: String(error) });
  }
  if (active === tab && tab.web === web) renderSearch(tab);
}

async function openBrave(localTab) {
  const url = new URL("https://search.brave.com/search");
  url.searchParams.set("q", localTab.query);
  let webTab = tabs.get(localTab.webTabId);
  if (!webTab) {
    webTab = { id: ++nextId, title: "Brave Search", page: false, localTabId: localTab.id };
    localTab.webTabId = webTab.id;
    tabs.set(webTab.id, webTab);
  }
  await activate(webTab);
  await navigate(webTab, url);
}

$("#open-brave").onclick = () => {
  const tab = active;
  run(() => active === tab && tab.query && onlineSearch.checked && openBrave(tab));
};

$("#omnibox").addEventListener("submit", (event) => {
  event.preventDefault();
  const input = address.value.trim();
  const tab = active;
  if (!input || !tab) return;
  const url = destination(input);
  if (!url && /^[a-z][a-z\d+.-]*:\/\//i.test(input)) {
    status.textContent = "Enter an HTTP or HTTPS website address.";
    return;
  }
  status.textContent = "";
  run(() => url ? navigate(tab, url) : search(tab, input));
});

for (const action of ["back", "forward", "reload"]) {
  $("#" + action).addEventListener("click", () => {
    const tab = active;
    run(() => command(tab, action));
  });
}

$("#new-tab").addEventListener("click", () => run(newTab));
$("#bookmark").addEventListener("click", () => {
  if (website(active.url)) saveBookmark(active.url, !bookmarks.includes(active.url));
});
$("#minimize").onclick = () => run(() => desktop.minimize());
$("#maximize").onclick = () => run(() => desktop.toggleMaximize());
$("#close").onclick = () => run(() => desktop.close());
function openPreferences() {
  return run(async () => {
    if (active?.page) await command(active, "hide");
    $("#duplicate-tab").disabled = !website(active?.url);
    $("#reopen-tab").disabled = !closedTabs.length;
    $("#unload-tabs").disabled = ![...tabs.values()].some((tab) => tab !== active && tab.page && tab.hasView);
    renderShield();
    preferences.showModal();
    await updateShieldStatus();
  });
}
$("#privacy").onclick = openPreferences;
$("#site-protection").onclick = openPreferences;

$("#duplicate-tab").onclick = () => {
  const url = website(active?.url);
  preferences.close();
  if (url) run(() => newTab(url));
};
$("#reopen-tab").onclick = () => {
  const url = website(closedTabs.pop());
  preferences.close();
  if (url) run(() => newTab(url));
};
$("#unload-tabs").onclick = () => run(async () => {
  for (const tab of tabs.values()) {
    if (tab === active || !tab.page || !tab.hasView) continue;
    const current = website(await command(tab, "location")) ?? website(tab.url);
    if (!current) continue;
    await command(tab, "close");
    Object.assign(tab, { page: false, hasView: false, suspended: true, url: current.href });
  }
  renderTabs();
  $("#unload-tabs").disabled = true;
});
preferences.addEventListener("close", () => {
  run(() => active?.page && command(active, "show", { bounds: bounds() }));
});
remember.onchange = () => localStorage.setItem("cirrus-remember", JSON.stringify(remember.checked));
onlineSearch.onchange = () => {
  localStorage.setItem("cirrus-online-search", JSON.stringify(onlineSearch.checked));
};
$("#clear-history").onclick = () => {
  history = [];
  localStorage.removeItem("cirrus-history");
  renderSearch(active);
};

window.addEventListener("keydown", (event) => {
  if (event.ctrlKey && event.shiftKey && !event.altKey && event.key.toLowerCase() === "s") {
    event.preventDefault();
    toggleSidebar();
    return;
  }
  if (!event.ctrlKey || event.altKey) return;
  const key = event.key.toLowerCase();
  if (key === "t" && event.shiftKey && closedTabs.length) {
    event.preventDefault();
    run(() => newTab(website(closedTabs.pop())));
    return;
  }
  if (event.shiftKey || !["l", "t", "w"].includes(key)) return;
  event.preventDefault();
  if (key === "l") { address.focus(); address.select(); }
  if (key === "t") run(newTab);
  if (key === "w" && active) closeTab(active);
});

new ResizeObserver(() => {
  if (active?.page) {
    run(() => active?.page && !preferences.open && command(active, "show", { bounds: bounds() }));
  }
}).observe(viewport);

listen("cirrus-download-finished", ({ payload }) => {
  status.textContent = payload ? "Download complete." : "Download did not finish.";
}).catch(console.error);
listen("cirrus-shield-error", () => {
  shieldError = true;
  if (preferences.open) run(updateShieldStatus);
}).catch(console.error);

let locationPending = false;
setInterval(() => {
  const tab = active;
  if (locationPending || document.hidden || !tab?.page) return;
  locationPending = true;
  run(async () => {
    try {
      if (tab !== active || !tab.page || document.hidden) return;
      const url = await command(tab, "location");
      const parsed = website(url);
      if (!parsed || url === tab.lastSeen) return;
      tab.lastSeen = url;
      tab.url = url;
      tab.title = parsed.hostname;
      record(url);
      if (document.activeElement !== address) address.value = url;
      renderTabs();
      $("#bookmark").setAttribute("aria-pressed", String(bookmarks.includes(url)));
      renderShield();
    } finally {
      locationPending = false;
    }
  });
}, 1500);

run(syncShield);
run(newTab);
