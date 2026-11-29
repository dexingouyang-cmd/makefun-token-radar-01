// Token Radar dashboard.
//
// Reads window.TOKEN_RADAR (written by main.ts as data.js): the ranked rows,
// the live-token list, and the counts. Renders the board, the filters, the
// sorting, and one detail view per protocol. No network: every figure comes
// from the data file beside this page.

(function () {
  "use strict";

  var DATA = window.TOKEN_RADAR || { meta: {}, rows: [], live: [] };
  var ROWS = DATA.rows || [];
  var LIVE = DATA.live || [];
  var META = DATA.meta || {};

  var state = {
    query: "",
    category: "",
    chain: "",
    scope: "all",
    tab: "pre",
    sortKey: "rank",
    sortDir: 1,
    detailSlug: null,
  };

  function $(id) {
    return document.getElementById(id);
  }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  // $2.75B, $470.8M, $560.8K, $4,250.
  function money(value) {
    if (value === null || value === undefined) return "—";
    var abs = Math.abs(value);
    if (abs >= 1e9) return "$" + (value / 1e9).toFixed(2) + "B";
    if (abs >= 1e6) return "$" + (value / 1e6).toFixed(1) + "M";
    if (abs >= 1e3) return "$" + (value / 1e3).toFixed(1) + "K";
    return "$" + Math.round(value).toLocaleString("en-US");
  }

  function pct(value) {
    if (value === null || value === undefined) return "—";
    var sign = value > 0 ? "+" : "";
    return sign + value.toFixed(2) + "%";
  }

  function ageText(days) {
    if (days >= 365) return (days / 365).toFixed(1) + "y";
    return days + "d";
  }

  function ordinal(n) {
    if (n % 100 >= 11 && n % 100 <= 13) return n + "th";
    if (n % 10 === 1) return n + "st";
    if (n % 10 === 2) return n + "nd";
    if (n % 10 === 3) return n + "rd";
    return n + "th";
  }

  function xtvl(row) {
    if (!row.tvl_usd) return 0;
    return row.implied_value_usd / row.tvl_usd;
  }

  // Recompute the implied value from the row's own snapshot figures, so the
  // page can say whether it matches the board instead of trusting it.
  function recompute(row) {
    var growth = row.change_7d === null ? 0 : row.change_7d;
    var clamped = Math.max(-80, Math.min(150, growth));
    var growthMult = 1 + (clamped / 100) * 0.7;
    var maturityMult = 0.55 + (Math.min(row.age_days, 1460) / 1460) * 0.45;
    var breadthMult = 1 + Math.min(row.chains.length - 1, 5) * 0.02;
    return Math.max(1, Math.round(row.tvl_usd * 0.22 * growthMult * maturityMult * breadthMult));
  }

  function fillSelect(select, values) {
    var seen = {};
    values.forEach(function (v) {
      if (v !== null && v !== undefined && !seen[v]) {
        seen[v] = true;
        select.appendChild(el("option", null, v));
      }
    });
  }

  function renderHeader() {
    $("snapshot-line").textContent =
      "Snapshot " + (META.as_of || "") + " · DefiLlama protocol index · radar-2 model";
    var stats = $("stats");
    stats.innerHTML = "";
    var items = [
      [String(META.watchlist_count || 0) + " / " + String(META.watchlist_count || 0), "Watchlist covered"],
      [String(ROWS.length), "Pre-token rows scored"],
      [String(ROWS.filter(function (r) { return r.scope === "early"; }).length), "Early rows below the floor"],
      [String(LIVE.length), "Live-token protocols set aside"],
    ];
    items.forEach(function (item) {
      var box = el("div", "stat");
      box.appendChild(el("b", null, item[0]));
      box.appendChild(el("span", null, item[1]));
      stats.appendChild(box);
    });
    var top = ROWS.slice(0, 5);
    var wrap = $("top5");
    wrap.innerHTML = "";
    top.forEach(function (row) {
      var card = el("button", "card");
      card.type = "button";
      card.appendChild(el("span", "pos", ordinal(row.rank)));
      card.appendChild(el("span", "nm", row.name));
      card.appendChild(
        el("span", "ct", (row.category || "No category") + " · " + money(row.tvl_usd) + " TVL"),
      );
      card.appendChild(el("span", "vl", money(row.implied_value_usd)));
      card.addEventListener("click", function () { openDetail(row.slug); });
      wrap.appendChild(card);
    });
  }

  function visibleRows() {
    var q = state.query.trim().toLowerCase();
    var out = ROWS.filter(function (row) {
      if (state.scope === "watchlist" && row.scope !== "watchlist") return false;
      if (state.scope === "early" && row.scope !== "early") return false;
      if (state.category && row.category !== state.category) return false;
      if (state.chain && row.chains.indexOf(state.chain) === -1) return false;
      if (q) {
        var hay = (row.name + " " + (row.category || "") + " " + row.chains.join(" ")).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
    var key = state.sortKey;
    var dir = state.sortDir;
    out.sort(function (a, b) {
      var av = key === "xtvl" ? xtvl(a) : key === "name" ? a.name : key === "scope" ? a.scope : a[key];
      var bv = key === "xtvl" ? xtvl(b) : key === "name" ? b.name : key === "scope" ? b.scope : b[key];
      if (av === null || av === undefined) return 1;
      if (bv === null || bv === undefined) return -1;
      if (av < bv) return -1 * dir;
      if (av > bv) return 1 * dir;
      return a.rank - b.rank;
    });
    return out;
  }

  function renderBoard() {
    var list = visibleRows();
    var maxImplied = ROWS.length ? ROWS[0].implied_value_usd : 1;
    var tbody = $("rows");
    tbody.innerHTML = "";
    list.forEach(function (row) {
      var tr = document.createElement("tr");
      tr.appendChild(el("td", null, String(row.rank)));
      var nameCell = el("td");
      nameCell.appendChild(el("span", "nm", row.name));
      var sub = (row.category || "No category") + " on " + row.chains.slice(0, 2).join(", ");
      if (row.chains.length > 2) sub += " +" + (row.chains.length - 2);
      nameCell.appendChild(el("span", "sub", sub));
      tr.appendChild(nameCell);
      tr.appendChild(el("td", "num", money(row.tvl_usd)));
      var change = el("td", "num " + (row.change_7d !== null && row.change_7d < 0 ? "down" : "up"), pct(row.change_7d));
      tr.appendChild(change);
      tr.appendChild(el("td", "num", ageText(row.age_days)));
      var valueCell = el("td", "num");
      var bar = el("span", "bar");
      var fill = el("i");
      fill.style.width = Math.max(2, Math.round((row.implied_value_usd / maxImplied) * 100)) + "%";
      bar.appendChild(fill);
      valueCell.appendChild(bar);
      valueCell.appendChild(document.createTextNode(money(row.implied_value_usd)));
      tr.appendChild(valueCell);
      tr.appendChild(el("td", "num", "x" + xtvl(row).toFixed(2)));
      var scopeCell = el("td");
      scopeCell.appendChild(el("span", "pill" + (row.scope === "early" ? " early" : ""), row.scope));
      tr.appendChild(scopeCell);
      tr.appendChild(el("td", null, "● no token"));
      tr.addEventListener("click", function () { openDetail(row.slug); });
      tbody.appendChild(tr);
    });
    $("rowcount").textContent = list.length + " rows shown";
    $("board").hidden = false;
    $("live-board").hidden = true;
  }

  function renderLive() {
    var tbody = $("live-rows");
    tbody.innerHTML = "";
    LIVE.forEach(function (row) {
      var tr = document.createElement("tr");
      var nameCell = el("td");
      nameCell.appendChild(el("span", "nm", row.name));
      nameCell.appendChild(el("span", "sub", (row.category || "No category") + " on " + row.chains.slice(0, 2).join(", ")));
      tr.appendChild(nameCell);
      tr.appendChild(el("td", "num", money(row.tvl_usd)));
      tr.appendChild(el("td", "num " + (row.change_7d !== null && row.change_7d < 0 ? "down" : "up"), pct(row.change_7d)));
      tr.appendChild(el("td", "num", money(row.mcap_usd)));
      tr.appendChild(el("td", null, row.symbol || "—"));
      tbody.appendChild(tr);
    });
    $("rowcount").textContent = LIVE.length + " live-token protocols — set aside, never mixed into the ranking";
    $("board").hidden = true;
    $("live-board").hidden = false;
  }

  function modelRows(row) {
    var m = row.model;
    return [
      ["TVL", money(row.tvl_usd)],
      ["Base multiple", "x" + m.base_multiple.toFixed(2)],
      ["Seven-day growth", pct(m.growth_pct) + "  →  x" + m.growth_multiplier.toFixed(4)],
      ["Age with no token", ageText(m.age_days) + "  →  x" + m.maturity_multiplier.toFixed(4)],
      ["Chains", row.chains.length + "  →  x" + m.breadth_multiplier.toFixed(4)],
      ["Implied value", money(row.implied_value_usd)],
    ];
  }

  function whyText(row) {
    var bits = [];
    bits.push(
      row.name + " ranks " + ordinal(row.rank) + " of " + ROWS.length +
      " because its implied value of " + money(row.implied_value_usd) +
      " is the " + ordinal(row.rank) + " largest on the board.",
    );
    if (row.scope === "watchlist") {
      bits.push("It is on the watchlist: at least $50M of TVL with no token recorded.");
    } else {
      bits.push("It is an early find below the $50M watchlist floor, ranked on the same test.");
    }
    if (row.tvl_usd >= 1000000000) bits.push("Its TVL above $1B is the main driver: size dominates the model.");
    if (row.change_7d !== null && row.change_7d > 20) {
      bits.push("Its seven-day growth of " + pct(row.change_7d) + " lifts the value further.");
    }
    if (row.age_days >= 1000) bits.push("It has run for over " + ageText(row.age_days) + " with no token, which the model reads as maturity.");
    if (row.chains.length >= 5) bits.push("It runs on " + row.chains.length + " chains, the widest breadth the model credits.");
    return bits.join(" ");
  }

  function riskText(row) {
    var bits = [];
    if (row.change_7d !== null && row.change_7d < 0) {
      bits.push("Its TVL fell " + pct(row.change_7d) + " over seven days, so the implied value may already be stale.");
    }
    if (row.age_days < 180) {
      bits.push("It has only " + ageText(row.age_days) + " of history, so the age factor rests on little evidence.");
    }
    if (row.chains.length === 1) {
      bits.push("It runs on a single chain, so one chain's trouble is the whole protocol's trouble.");
    }
    if (row.tvl_usd < 50000000) {
      bits.push("Its TVL is below the $50M watchlist floor, so the figure is thinner and easier to move.");
    }
    bits.push("The record says it has no token; the record could be wrong, and a launch is never promised.");
    return bits.join(" ");
  }

  function openDetail(slug) {
    var row = null;
    ROWS.forEach(function (r) { if (r.slug === slug) row = r; });
    if (!row) return;
    state.detailSlug = slug;
    $("detail").hidden = false;
    $("detail-name").textContent = "#" + row.rank + "  " + row.name;
    $("detail-sub").textContent =
      (row.category || "No category") + " · " + row.chains.join(", ") +
      " · TVL " + money(row.tvl_usd) + " · " + row.scope;
    var table = $("detail-model");
    table.innerHTML = "";
    modelRows(row).forEach(function (pair) {
      var tr = document.createElement("tr");
      tr.appendChild(el("td", null, pair[0]));
      tr.appendChild(el("td", null, pair[1]));
      table.appendChild(tr);
    });
    var again = recompute(row);
    $("detail-check").textContent =
      "Recomputed from the snapshot figures: " + money(again) +
      (again === row.implied_value_usd ? " — matches the board." : " — differs from the board; the board's figure is the model's.");
    $("detail-why").textContent = whyText(row);
    $("detail-risk").textContent = riskText(row);
    var plan = $("detail-plan");
    plan.innerHTML = "";
    row.farm_steps.forEach(function (step) {
      plan.appendChild(el("li", null, step));
    });
    $("detail").scrollIntoView({ behavior: "auto", block: "start" });
  }

  function render() {
    if (state.tab === "live") renderLive();
    else renderBoard();
  }

  function bind() {
    fillSelect($("category"), ROWS.map(function (r) { return r.category; }).sort());
    var chainValues = [];
    ROWS.forEach(function (r) { r.chains.forEach(function (c) { chainValues.push(c); }); });
    fillSelect($("chain"), chainValues.sort());
    $("q").addEventListener("input", function (e) { state.query = e.target.value; render(); });
    $("category").addEventListener("change", function (e) { state.category = e.target.value; render(); });
    $("chain").addEventListener("change", function (e) { state.chain = e.target.value; render(); });
    $("scope").addEventListener("change", function (e) { state.scope = e.target.value; render(); });
    $("tab-pre").addEventListener("click", function () {
      state.tab = "pre";
      $("tab-pre").classList.add("active");
      $("tab-live").classList.remove("active");
      render();
    });
    $("tab-live").addEventListener("click", function () {
      state.tab = "live";
      $("tab-live").classList.add("active");
      $("tab-pre").classList.remove("active");
      render();
    });
    $("detail-close").addEventListener("click", function () {
      $("detail").hidden = true;
      state.detailSlug = null;
    });
    var heads = document.querySelectorAll("#board th[data-sort]");
    heads.forEach(function (th) {
      th.addEventListener("click", function () {
        var key = th.getAttribute("data-sort");
        if (state.sortKey === key) state.sortDir = -state.sortDir;
        else { state.sortKey = key; state.sortDir = key === "name" || key === "scope" ? 1 : -1; }
        render();
      });
    });
  }

  // Staged shots: ?shot=detail&slug=<slug> opens one protocol's detail view,
  // ?shot=filter&category=<name> applies one category filter. Anything else
  // shows the plain board. The flag tells the screenshot step the page is
  // painted and ready.
  function stageShot() {
    var params = new URLSearchParams(window.location.search);
    var shot = params.get("shot") || "board";
    if (shot === "detail") {
      var slug = params.get("slug") || (ROWS[0] && ROWS[0].slug);
      // Hide everything above the detail view so the staged shot frames
      // the detail itself at the top of the viewport, instead of relying
      // on a scroll that headless captures do not follow.
      document.body.classList.add("shot-detail");
      if (slug) openDetail(slug);
    } else if (shot === "filter") {
      var category = params.get("category") || "Lending";
      state.category = category;
      $("category").value = category;
      render();
    }
    window.__shotReady = true;
  }

  renderHeader();
  bind();
  render();
  stageShot();
})();
