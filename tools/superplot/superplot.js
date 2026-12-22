// labmate.tools — 13.1 SuperPlot & Dot Plot Maker (page)
(function () {
  "use strict";
  var LM = window.LM, E = window.LME, S = window.LMSP, V = window.LMSPD;
  var KEY = "labmate.superplot.v1";
  var $ = function (id) { return document.getElementById(id); };
  var esc = LM.esc;

  // ---------------------------------------------------------------- state
  function fresh() {
    return {
      text: "", src: "", map: null, example: false,
      order: [], hidden: {}, names: {}, gcol: {}, rcol: {}, ctrl: "",
      set: { center: "mean", scale: "lin", design: "auto", spread: "welch", test: "param", cmp: "ctrl" },
      fig: { type: "super", size: "85", w: "85", h: "75", font: "7", dot: "2.6", pal: "okabe", err: "sem", color: "rep", vals: true, means: true, lines: true, legend: true, nlab: true, ann: "stars", grid: false, title: "", ylab: "", ymin: "", ymax: "" },
      show: {}, words: { value: "", rep: "" }
    };
  }
  function clean(s) { // a stored or opened state, with anything missing filled in
    var f = fresh(), o = fresh();
    if (!s || typeof s !== "object") return f;
    ["set", "fig", "words"].forEach(function (g) { Object.keys(f[g]).forEach(function (k) { if (s[g] && typeof s[g][k] === typeof f[g][k]) o[g][k] = s[g][k]; }); });
    ["hidden", "names", "gcol", "rcol", "show"].forEach(function (k) { if (s[k] && typeof s[k] === "object") o[k] = s[k]; });
    ["gcol", "rcol"].forEach(function (k) { Object.keys(o[k]).forEach(function (n) { if (!/^#[0-9a-f]{6}$/i.test(o[k][n])) delete o[k][n]; }); });
    if (typeof s.text === "string") o.text = s.text;
    if (typeof s.src === "string") o.src = s.src;
    if (typeof s.ctrl === "string") o.ctrl = s.ctrl;
    if (Array.isArray(s.order)) o.order = s.order.map(String);
    if (s.map && s.map.cols) o.map = s.map;
    o.example = !!s.example;
    return o;
  }
  var stored = LM.load(KEY), state = clean(stored), firstVisit = !stored;
  var grid = [], det = null, data = null, res = null, fig = null, msgs = null, sheets = null;
  function save() { LM.save(KEY, state); }
  function touched() { state.example = false; }

  // ---------------------------------------------------------------- data
  function gridText(g) { return g.map(function (r) { return Array.prototype.map.call(r || [], function (c) { return String(c == null ? "" : c).replace(/[\t\r\n]+/g, " "); }).join("\t"); }).join("\n"); }
  // a new table: forget everything that belonged to the old one, keep the look of the figure
  function setText(text, src, keep) {
    var old = state, f = fresh();
    state.text = text; state.src = src || ""; state.map = null; msgs = null;
    if (!keep) { f.fig = old.fig; f.set = old.set; f.text = text; f.src = state.src; f.words = old.words; f.fig.ylab = ""; f.fig.title = ""; f.fig.ymin = ""; f.fig.ymax = ""; f.set.scale = "lin"; f.set.design = "auto"; state = f; }
    parse();
    // the name of the value column makes a first axis title
    if (!keep && state.map && state.map.layout === "long" && state.map.header) state.fig.ylab = det.names[state.map.cols.v] || "";
  }
  function parse() {
    grid = S.trimGrid(E.textGrid(state.text));
    det = grid.length ? S.detect(grid) : null;
    if (!det) { data = null; state.map = null; return; }
    var w = grid[0].length, m = state.map, bad = m && [m.cols.g, m.cols.v, m.cols.r, m.rep].some(function (c) { return c >= w; });
    if (!m || bad) state.map = { layout: det.layout, header: det.header, cols: det.cols, rep: det.rep };
    data = S.toRows(grid, det, state.map);
  }
  function readFile(file) {
    return file.arrayBuffer().then(function (buf) {
      var u = new Uint8Array(buf);
      if (u[0] === 0x50 && u[1] === 0x4B) return E.unzip(buf).then(function (z) { if (!z["xl/workbook.xml"]) throw new Error("zipother"); return E.readXlsx(z); }).then(function (sh) {
        sh = sh.filter(function (s) { return S.trimGrid(s.grid).length > 1; });
        if (!sh.length) throw new Error("nosheet");
        sheets = { file: file.name, list: sh, cur: 0 };
        setText(gridText(sh[0].grid), file.name + (sh.length > 1 ? " · " + sh[0].name : ""));
      });
      if (u[0] === 0xD0 && u[1] === 0xCF) throw new Error("xls");
      var t = E.decode(u); sheets = null;
      if (/^\s*\{/.test(t)) return openRecord(JSON.parse(t), file.name);
      setText(t, file.name);
    }).catch(function (e) {
      var m = String(e && e.message || e);
      msgs = [{ t: file.name + ": " + (m === "xls" ? "old .xls files can't be read in the browser. Save as .xlsx or .csv." : m === "nosheet" ? "no table found in this workbook." : /zip/.test(m) ? "not an Excel workbook. Save the table as .xlsx or .csv." : "could not be read as a table or a saved record.") }];
    }).then(render);
  }
  function loadExample() {
    return fetch("example-migration.csv").then(function (r) { if (!r.ok) throw new Error("x"); return r.text(); }).then(function (t) {
      state = fresh(); sheets = null;
      setText(t, "example-migration.csv");
      state.example = true; state.words = { value: "cell", rep: "independent experiment" };
      render();
    }).catch(function () { msgs = [{ t: "The example file could not be loaded." }]; render(); });
  }

  // ---------------------------------------------------------------- words
  function plural(w, n) { return n === 1 ? w : /[^aeiou]y$/.test(w) ? w.slice(0, -1) + "ies" : /(s|x|ch|sh)$/.test(w) ? w + "es" : w === "mouse" ? "mice" : w + "s"; }
  function wVal() { return state.words.value.trim() || "measurement"; }
  function wRep() { return state.words.rep.trim() || (res && res.hasRep ? "independent experiment" : wVal()); }
  function repWord() { return "Exp."; }
  function gName(g) { return (state.names[g] || "").trim() || g; }
  function pTxt(p) { return !isFinite(p) ? "—" : p < 0.0001 ? "p < 0.0001" : "p = " + S.fmtP(p); }
  function n3(v) { return v == null || !isFinite(v) ? "—" : LM.fmt(v, 4); }
  var KIND = {
    paired: "paired t-test", welch: "Welch's t-test", student: "Student's t-test", wilcoxon: "Wilcoxon signed-rank test", mannWhitney: "Mann–Whitney U test",
    rm: "repeated-measures one-way ANOVA", rmGG: "repeated-measures one-way ANOVA with Greenhouse–Geisser correction", anova: "one-way ANOVA", welchAnova: "Welch's ANOVA", friedman: "Friedman test", kruskal: "Kruskal–Wallis test"
  };
  function postName(T) {
    if (T.post === "tukey") return "Tukey's test";
    if (T.post === "dunnett") return "Dunnett's test";
    if (T.post === "gamesHowell") return "the Games–Howell test";
    if (T.post === "holm") return (T.rank ? (T.design === "paired" ? "Wilcoxon signed-rank tests" : "Mann–Whitney tests") : T.design === "paired" ? "paired t-tests" : "Welch's t-tests") + " with Holm's correction";
    return "";
  }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  var ERR = { sem: "SEM", sd: "SD", ci: "95% CI" };

  // ---------------------------------------------------------------- analysis
  function analyse() {
    var s = state.set;
    return S.analyse(data.rows, { center: s.center, log: s.scale === "log", design: s.design, spread: s.spread, rank: s.test === "rank", cmp: s.cmp, ctrl: state.ctrl, order: state.order, hidden: state.hidden });
  }
  function pkey(q) { return q.a + "\u0001" + q.b; }
  function shown(q) {
    if (!isFinite(q.pAdj)) return false;
    var v = state.show[pkey(q)];
    return v != null ? v : res.test.pairs.length <= 3 || q.pAdj < 0.05;
  }
  function numOr(s) { var v = LM.parse(s); return v == null || isNaN(v) ? null : v; }
  function clampN(s, lo, hi, d) { var v = LM.parse(s); return v == null || isNaN(v) ? d : Math.max(lo, Math.min(hi, v)); }
  function drawOpts(x) {
    var f = state.fig, labels = {};
    res.all.forEach(function (g) { labels[g] = gName(g); });
    return Object.assign({
      type: f.type, w: f.size === "custom" ? clampN(f.w, 30, 300, 85) : +f.size, h: clampN(f.h, 30, 300, 75), font: clampN(f.font, 4, 24, 7), dot: clampN(f.dot, 0.8, 12, 2.6),
      pal: f.pal, err: f.err, color: f.color, vals: f.vals, means: f.means, lines: f.lines, legend: f.legend, nlab: f.nlab, ann: f.ann, grid: f.grid, title: f.title.trim(), ylab: f.ylab.trim(), ymin: numOr(f.ymin), ymax: numOr(f.ymax),
      labels: labels, gcol: state.gcol, rcol: state.rcol, repWord: repWord(), ctrl: state.set.cmp === "ctrl" ? res.ctrl : null,
      pairs: res.test.pairs.filter(shown).map(function (q) { return { a: q.a, b: q.b, star: f.ann === "stars", text: f.ann === "stars" ? S.stars(q.pAdj) : pTxt(q.pAdj) }; })
    }, x);
  }

  // ---------------------------------------------------------------- render
  function segSet(id, v) { Array.prototype.forEach.call($(id).querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === String(v))); }); }
  function put(id, v) { if (document.activeElement !== $(id)) $(id).value = v; }
  function render() {
    var ok = !!(data && data.rows.length);
    res = ok ? analyse() : null;
    if (res && !res.groups.length) ok = true;
    document.body.classList.toggle("el-empty", !ok);
    $("wait").hidden = ok;
    $("exampleNote").hidden = !state.example;
    put("table", state.text);
    renderRead();
    if (res) { renderGroups(); renderControls(); renderFigure(); renderStats(); }
    else { fig = null; $("figure").innerHTML = ""; $("warnings").innerHTML = ""; }
    save();
  }
  function renderRead() {
    var h = (msgs || []).map(function (m) { return '<span class="bad">✗ ' + esc(m.t) + "</span>"; });
    if (data) {
      if (!data.rows.length) h.push('<span class="bad">✗ No numbers found with this layout. Check THE TABLE IS and the columns.</span>');
      else if (state.src) h.push("<span>" + esc(state.src) + ": " + data.rows.length + " values read.</span>");
      if (data.bad) h.push('<span class="bad">' + data.bad + " cell" + (data.bad > 1 ? "s are" : " is") + " not a number and " + (data.bad > 1 ? "were" : "was") + " left out (" + esc(data.badEx.join(", ")) + ").</span>");
      if (data.noRep) h.push('<span class="bad">' + data.noRep + " value" + (data.noRep > 1 ? "s have" : " has") + " no experiment and " + (data.noRep > 1 ? "were" : "was") + " left out.</span>");
      if (data.noGrp) h.push('<span class="bad">' + data.noGrp + " value" + (data.noGrp > 1 ? "s have" : " has") + " no group name and " + (data.noGrp > 1 ? "were" : "was") + " left out.</span>");
      if (data.cut) h.push('<span class="bad">Only the first ' + S.MAX_ROWS + " values are used; " + data.cut + " more were left out.</span>");
    }
    $("loadMsg").innerHTML = h.join("");
    $("mapBox").hidden = !det;
    $("sheetBox").hidden = !(sheets && sheets.list.length > 1);
    if (sheets) $("sheetSel").innerHTML = sheets.list.map(function (s, i) { return '<option value="' + i + '"' + (i === sheets.cur ? " selected" : "") + ">" + esc(s.name) + "</option>"; }).join("");
    if (!det) return;
    var m = state.map, long = m.layout === "long";
    segSet("layoutSeg", m.layout);
    $("longCols").hidden = !long; $("wideCols").hidden = long || det.dup;
    var opt = function (sel, extra) { return (extra || "") + det.names.map(function (n, i) { return '<option value="' + i + '"' + (i === sel ? " selected" : "") + ">" + esc(m.header ? n : "Column " + (i + 1)) + "</option>"; }).join(""); };
    $("colG").innerHTML = opt(m.cols.g); $("colV").innerHTML = opt(m.cols.v);
    $("colR").innerHTML = opt(m.cols.r, '<option value="-1"' + (m.cols.r < 0 ? " selected" : "") + ">— none —</option>");
    $("repSel").innerHTML = '<option value="-1"' + (m.rep === -1 ? " selected" : "") + '>not given: every value counts alone</option><option value="-2"' + (m.rep === -2 ? " selected" : "") + ">the row: same row = same experiment</option>" + det.names.map(function (n, i) { return '<option value="' + i + '"' + (i === m.rep ? " selected" : "") + ">in column: " + esc(m.header ? n : i + 1) + "</option>"; }).join("");
    $("headChk").checked = !!m.header;
  }
  function renderGroups() {
    var reps = res.reps.slice(0, 12), more = res.reps.length - reps.length;
    var pal = V.PALETTES[state.fig.pal] || V.PALETTES.okabe, byRep = state.fig.color === "rep" && res.hasRep;
    var a = document.activeElement;
    if (!(a && a.hasAttribute && a.hasAttribute("data-gname") && $("grpRows").contains(a) && $("grpRows").children.length === res.all.length)) {
      $("grpHead").innerHTML = "<tr><th>ORDER</th><th>COLOR</th><th>GROUP NAME ON THE FIGURE</th><th>CONTROL</th><th>SHOW</th><th class='n'>n</th>" + (res.hasRep ? reps.map(function (r) {
        return "<th class='n sp-rep' title='values in " + esc(r) + "'>" + esc(/^\d+$/.test(r) ? "EXP. " + r : r) + "</th>";
      }).join("") + (more > 0 ? "<th class='n'>+" + more + "</th>" : "") : "<th class='n'>VALUES</th>") + "</tr>";
      $("grpRows").innerHTML = res.all.map(function (g, i) {
        var hid = !!state.hidden[g], G = res.groups.filter(function (x) { return x.name === g; })[0], col = state.gcol[g] || pal[i % pal.length];
        var cells = res.hasRep ? reps.map(function (r) { var c = data.rows.filter(function (x) { return x.g === g && x.r === r; }).length; return '<td class="n' + (c ? "" : " sp-miss") + '">' + (c || "none") + "</td>"; }).join("") + (more > 0 ? "<td></td>" : "") : '<td class="n">' + data.rows.filter(function (x) { return x.g === g; }).length + "</td>";
        return '<tr data-g="' + esc(g) + '"' + (hid ? ' class="is-dim"' : "") + '><td class="sp-ord"><button type="button" data-mv="-1" aria-label="Move ' + esc(g) + ' left"' + (i ? "" : " disabled") + '>↑</button><button type="button" data-mv="1" aria-label="Move ' + esc(g) + ' right"' + (i < res.all.length - 1 ? "" : " disabled") + ">↓</button></td>" +
          '<td><input type="color" data-gcol value="' + col.toLowerCase() + '" aria-label="Color of ' + esc(g) + '"' + (byRep ? ' disabled title="Points are colored by experiment; set COLOR BY to GROUP to use this"' : "") + "></td>" +
          '<td><input type="text" class="pp-in pp-name" data-gname value="' + esc(gName(g)) + '" aria-label="Name of ' + esc(g) + '"></td>' +
          '<td><label class="lu-ctl"><input type="radio" name="ctrl" data-ctrl aria-label="' + esc(g) + ' is the control"' + (g === res.ctrl ? " checked" : "") + (hid ? " disabled" : "") + "></label></td>" +
          '<td><input type="checkbox" class="sp-ck" data-show aria-label="Show ' + esc(g) + '"' + (hid ? "" : " checked") + '></td><td class="n"><b>' + (G ? G.n : "—") + "</b></td>" + cells + "</tr>";
      }).join("");
    }
    var rl = $("repCols"); rl.hidden = !byRep;
    if (byRep && !(a && rl.contains(a))) rl.innerHTML = '<span class="presets-k">EXPERIMENT COLORS</span>' + res.reps.slice(0, 24).map(function (r, i) {
      var q = V.repStyle(i, pal), c = state.rcol[r] || q.color;
      return '<label class="sp-rc"><input type="color" data-rcol="' + esc(r) + '" value="' + c.toLowerCase() + '" aria-label="Color of experiment ' + esc(r) + '"><svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="' + V.path(q.shape, 7, 7, 4.6) + '" fill="' + c + '" stroke="#1a1a1a" stroke-width=".7"/></svg>' + esc(r) + "</label>";
    }).join("");
    $("nSay").innerHTML = res.hasRep ? "<b>n = " + esc(plural(wRep(), 2)) + ".</b> " + (res.tech ? "The " + esc(plural(wVal(), 2)) + " of each experiment are reduced to one " + state.set.center + " before any test; they are drawn, not counted." : "There is one value per group in each experiment.") :
      "<b>n = every value.</b> No experiment column was given, so each value is counted as independent. That is right for one value per mouse or per experiment, and wrong for cells or wells of the same dish.";
  }
  function renderControls() {
    var f = state.fig, s = state.set, tech = res.tech, T = res.test;
    segSet("typeSeg", f.type); segSet("errSeg", f.err); segSet("annSeg", f.ann); segSet("sizeSeg", f.size); segSet("colorSeg", f.color);
    segSet("scaleSeg", s.scale); segSet("centerSeg", s.center); segSet("designSeg", s.design); segSet("spreadSeg", s.spread); segSet("testSeg", s.test); segSet("cmpSeg", s.cmp);
    $("palSel").value = f.pal;
    put("wIn", f.size === "custom" ? f.w : f.size); $("wIn").disabled = f.size !== "custom";
    [["hIn", "h"], ["fontIn", "font"], ["dotIn", "dot"], ["titleIn", "title"], ["ylabIn", "ylab"], ["yminIn", "ymin"], ["ymaxIn", "ymax"]].forEach(function (q) { put(q[0], f[q[1]]); });
    [["ckVals", "vals"], ["ckMeans", "means"], ["ckLines", "lines"], ["ckLegend", "legend"], ["ckN", "nlab"], ["ckGrid", "grid"]].forEach(function (q) { $(q[0]).checked = f[q[1]]; });
    $("ckVals").disabled = $("ckMeans").disabled = !tech;
    $("ckLines").disabled = !(tech && T.design === "paired");
    $("ckLegend").disabled = !(res.hasRep && f.color === "rep");
    $("colorSeg").classList.toggle("is-off", !res.hasRep);
    $("centerOpt").hidden = !tech;
    Array.prototype.forEach.call($("errSeg").querySelectorAll("button"), function (b) { b.disabled = f.type === "box"; });
    Array.prototype.forEach.call($("designSeg").querySelectorAll("button"), function (b) { b.disabled = b.getAttribute("data-v") === "paired" && !T.canPair; });
    Array.prototype.forEach.call($("spreadSeg").querySelectorAll("button"), function (b) { b.disabled = s.test === "rank" || (T.k === 2 && T.design === "paired"); });
    put("wordV", state.words.value); put("wordR", state.words.rep);
  }
  function warn() {
    var w = [], T = res.test, f = state.fig, i = fig ? fig.info : {};
    var add = function (k, t, c) { w.push('<li class="' + (c || "") + '"><b>' + k + "</b>" + esc(t) + "</li>"); };
    if (res.flags.indexOf("norep") >= 0) add("WHAT IS n?", "Some groups have more than 12 values and no experiment is given. If these are cells, fields or wells from a few experiments, add a column that says which experiment each value came from. Counting them all as n makes the p-value far too small.");
    if (res.dropped) add("LOG SCALE", res.dropped + " value" + (res.dropped > 1 ? "s are" : " is") + " zero or negative, which has no logarithm, so " + (res.dropped > 1 ? "they were" : "it was") + " left out. Use the linear scale if they matter.");
    if (T.k > 1 && T.minN < 2) add("n = 1", "At least one group has a single " + wRep() + ", so there is no test. Repeat the experiment.");
    else if (res.flags.indexOf("fewn") >= 0) add("FEW REPEATS", "A group has fewer than 3 " + plural(wRep(), 2) + ". A test on two is hardly more than a guess.");
    if (T.left && T.left.length) add("INCOMPLETE", "Paired test: experiment" + (T.left.length > 1 ? "s " : " ") + T.left.join(", ") + " " + (T.left.length > 1 ? "do" : "does") + " not have every group and " + (T.left.length > 1 ? "are" : "is") + " left out of the test, but " + (T.left.length > 1 ? "stay" : "stays") + " in the figure and in the means.");
    if (i.clipped) add("CUT OFF", i.clipped + " point" + (i.clipped > 1 ? "s are" : " is") + " outside the Y range you set and not drawn. Say so in the legend, or widen the range.");
    if (i.barzero) add("BARS START AT 0", "A bar shows its value by its length, so its axis starts at 0. Use DOTS to zoom in.", "info");
    if (f.type === "bar" && res.log) add("NO BARS ON A LOG AXIS", "A log axis has no zero for a bar to stand on, so the mean is drawn as a line.", "info");
    if ((f.type === "box" || f.type === "violin") && res.groups.some(function (g) { return g.nObs < 5; })) add("FEW VALUES", (f.type === "box" ? "A box" : "A violin") + " drawn from fewer than 5 values shows a shape that isn't there. Use DOTS.");
    if (f.type === "box" && res.tech) add("BOX", "The boxes show the spread of all " + plural(wVal(), 2) + "; the test still uses the " + plural(wRep(), 2) + ".", "info");
    if (i.badrange) add("Y RANGE", "The highest Y must be above the lowest; your range was not used.");
    if (i.tight) add("TOO SMALL", "There is little room left for the data. Make the figure higher, or the text smaller.");
    if (T.rank && T.minP > 0.05) add("RANK TEST", "With this few repeats a rank-based test cannot get below p = " + S.fmtP(T.minP) + ", whatever the data. Use the t / ANOVA test.");
    $("warnings").innerHTML = w.join("");
  }
  function renderFigure() {
    if (!res.groups.length) { $("figure").innerHTML = '<p class="el-chart-wait">Every group is hidden. Tick SHOW for at least one.</p>'; fig = null; $("warnings").innerHTML = ""; return; }
    var o = drawOpts({ hover: true });
    fig = V.draw(res, o);
    $("figure").innerHTML = fig.svg;
    var svg = $("figure").firstChild; svg.removeAttribute("width"); svg.removeAttribute("height");
    svg.style.maxWidth = Math.round(o.w * 6.4) + "px";
    $("figSize").textContent = LM.fmt(o.w, 4) + " × " + LM.fmt(o.h, 4) + " mm, text " + LM.fmt(o.font, 3) + " pt; shown enlarged";
    warn();
  }
  function statText(q) {
    var r = q.stat; if (!r) return "—";
    if (r.t != null) return "t(" + LM.fmt(r.df, 3) + ") = " + LM.fmt(r.t, 3);
    if (r.U != null) return "U = " + r.U;
    if (r.W != null) return "W = " + r.W;
    return "";
  }
  function omniText(o) { return o.F != null ? "F(" + LM.fmt(o.df1, 3) + ", " + LM.fmt(o.df2, 3) + ") = " + LM.fmt(o.F, 3) : o.H != null ? "H(" + o.df + ") = " + LM.fmt(o.H, 3) : "χ²(" + o.df + ") = " + LM.fmt(o.Q, 3); }
  function why() {
    var T = res.test, out = [], s = state.set;
    if (T.k < 2) return ["Show at least two groups to compare them."];
    if (T.design === "paired") out.push((T.auto ? "Paired, because the same experiment names appear in every group: " : "Paired, as you chose: ") + "each experiment is compared with itself, which takes out the shift between days. If experiment 1 of one group has nothing to do with experiment 1 of another (different mice, for example), choose NOT PAIRED.");
    else if (s.design === "paired") out.push("Fewer than two experiments have every group, so a paired test isn't possible.");
    else out.push(res.hasRep && T.canPair ? "Not paired" + (T.auto ? ": too few experiments have every group." : ", as you chose: groups are compared as independent samples.") : "Not paired: " + (res.hasRep ? "the groups don't share their experiments." : "no experiment column says which values belong together."));
    if (T.rank) out.push("Rank-based: no assumption of a normal distribution, but it needs more repeats to show anything.");
    else if (T.k > 2 || T.design !== "paired") out.push(s.spread === "equal" ? "Equal spread is assumed in all groups, so their variation is pooled" + (T.k > 2 ? "" : " (Student's t-test)") + "." : T.k > 2 && T.design === "paired" ? "Spread may differ between the groups, so the degrees of freedom are corrected (Greenhouse–Geisser) and each comparison uses its own variation." : "Spread may differ between the groups (Welch). To match a program that assumes equal spread, choose EQUAL.");
    if (res.log) out.push("The test runs on log₁₀ values, so it compares ratios; the means are geometric means.");
    if (T.post) out.push("With " + T.k + " groups the overall test comes first; p-values between groups are corrected for the number of comparisons.");
    return out;
  }
  function renderStats() {
    var T = res.test, h = "";
    if (T.kind) {
      h = '<div class="presets-k">TEST ON n = ' + esc(plural(wRep(), 2).toUpperCase()) + '</div><p class="ic-big"><b>' + esc(cap(KIND[T.kind])) + "</b>" + (T.omni ? " — " + omniText(T.omni) + ", " + pTxt(T.omni.p) : "") + (T.post ? "; then " + esc(postName(T)) : "") + "</p>";
    }
    h += '<ul class="lu-why">' + why().map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("") + "</ul>";
    $("testBox").innerHTML = h;
    var naive = res.tech && T.pairs.some(function (q) { return isFinite(q.naive); });
    $("pairWrap").hidden = !T.pairs.length;
    $("pairHead").innerHTML = "<tr><th>ON FIGURE</th><th>COMPARISON</th><th class='n'>" + (res.log ? "RATIO" : "DIFFERENCE") + "</th><th class='n'>STATISTIC</th><th class='n'>P" + (T.post ? " (CORRECTED)" : "") + "</th>" + (naive ? "<th class='n sp-naive' title='Not a valid test: shown to see what counting every value would do'>IF EVERY " + esc(wVal().toUpperCase()) + " WERE n</th>" : "") + "</tr>";
    $("pairRows").innerHTML = T.pairs.map(function (q, i) {
      return '<tr><td><input type="checkbox" class="sp-ck" data-pair="' + i + '" aria-label="Show on the figure"' + (shown(q) ? " checked" : "") + (isFinite(q.pAdj) ? "" : " disabled") + "></td><td>" + esc(gName(q.a)) + " <small>vs</small> " + esc(gName(q.b)) + '</td><td class="n">' + (res.log ? n3(q.ratio) + "×" : (q.diff > 0 ? "+" : "") + n3(q.diff).replace("-", "−")) + '</td><td class="n">' + statText(q) +
        '</td><td class="n"><b>' + S.fmtP(q.pAdj) + "</b> <small>" + S.stars(q.pAdj) + "</small></td>" + (naive ? '<td class="n sp-naive"><s>' + S.fmtP(q.naive) + "</s></td>" : "") + "</tr>";
    }).join("");
    var bad = naive ? T.pairs.filter(function (q) { return q.naive < 0.05 && !(q.pAdj < 0.05); })[0] : null;
    $("naiveSay").hidden = !naive;
    if (naive) $("naiveSay").innerHTML = bad ? "<b>" + esc(gName(bad.a)) + " vs " + esc(gName(bad.b)) + "</b> looks significant only if every " + esc(wVal()) + " is counted as n (" + pTxt(bad.naive) + "). Across the " + res.reps.length + " experiments it isn't (" + pTxt(bad.pAdj) + ")." : "The crossed-out column is a Welch t-test that counts every " + esc(wVal()) + " as independent. It is there to compare, not to report.";
    $("sumHead").innerHTML = "<tr><th>GROUP</th><th class='n'>n</th><th class='n'>VALUES</th><th class='n'>" + (res.log ? "GEOMETRIC MEAN" : "MEAN") + "</th><th class='n'>SD</th><th class='n'>SEM</th><th class='n'>95% CI</th></tr>";
    $("sumRows").innerHTML = res.groups.map(function (g) {
      var x = g.sum, r = function (v) { return v ? n3(v[0]).replace("-", "−") + " to " + n3(v[1]).replace("-", "−") : "—"; }, half = function (v) { return v ? n3((v[1] - v[0]) / 2) : "—"; };
      return "<tr><td>" + esc(gName(g.name)) + '</td><td class="n">' + g.n + '</td><td class="n">' + g.nObs + '</td><td class="n"><b>' + n3(x.mean).replace("-", "−") + '</b></td><td class="n">' + (res.log ? r(x.sd) : half(x.sd)) + '</td><td class="n">' + (res.log ? r(x.sem) : half(x.sem)) + '</td><td class="n">' + r(x.ci) + "</td></tr>";
    }).join("");
    $("legendText").textContent = legendText(); $("methods").textContent = methodsText();
    $("algo").textContent = "Algorithm " + S.ALGO + " · all computation in this browser.";
  }

  // ---------------------------------------------------------------- the words for the paper
  function nPhrase() {
    var ns = res.groups.map(function (g) { return g.n; }), lo = Math.min.apply(null, ns), hi = Math.max.apply(null, ns);
    return "n = " + (lo === hi ? lo : lo + "–" + hi) + " " + plural(wRep(), hi);
  }
  function legendText() {
    if (!res.groups.length) return "";
    var f = state.fig, T = res.test, tech = res.tech, p = [], val = wVal(), byRep = f.color === "rep" && res.hasRep;
    var vals = tech ? f.vals : true, means = tech && (f.means || (!f.vals && f.type !== "box" && f.type !== "violin"));
    if (f.type === "violin") p.push("Violins show the distribution of all " + plural(val, 2) + ".");
    if (f.type === "box") p.push("Boxes show the median and quartiles of all " + plural(val, 2) + "; whiskers reach the last value within 1.5 × the interquartile range.");
    if (tech && vals) p.push("Each small dot is one " + val + (byRep ? ", colored by experiment" : "") + ".");
    if (means) p.push((vals ? "Large markers are" : "Each marker is") + " the " + state.set.center + " of one " + wRep() + (byRep ? " (color and shape)" : "") + (f.lines && T.design === "paired" ? "; lines join the groups of the same experiment" : "") + ".");
    if (!tech) p.push("Each dot is one " + wRep() + ".");
    if (f.type !== "box") p.push((f.type === "bar" && !res.log ? "Bars" : "Horizontal lines") + " are the " + (res.log ? "geometric mean" : "mean") + "; error bars are " + ERR[f.err] + ", " + nPhrase() + ".");
    else p.push(cap(nPhrase()) + ".");
    if (tech) { var c = res.groups.map(function (g) { return g.nObs; }), a = Math.min.apply(null, c), b = Math.max.apply(null, c); p.push((a === b ? a : a + "–" + b) + " " + plural(val, b) + " per group."); }
    if (T.kind) {
      p.push(cap(KIND[T.kind]) + (res.log ? " on log₁₀ values" : "") + (T.post ? " followed by " + postName(T) : "") + (state.set.cmp === "ctrl" && T.k > 2 ? ", each group vs " + gName(res.ctrl) : "") + (T.k === 2 ? ", two-sided" : "") + ".");
      if (f.ann === "stars" && T.pairs.some(shown)) {
        var used = {}; T.pairs.filter(shown).forEach(function (q) { used[S.stars(q.pAdj)] = 1; });
        p.push([["*", "* p < 0.05"], ["**", "** p < 0.01"], ["***", "*** p < 0.001"], ["****", "**** p < 0.0001"], ["ns", "ns, not significant"]].filter(function (q) { return used[q[0]]; }).map(function (q) { return q[1]; }).join("; ") + ".");
      }
    }
    if (fig && fig.info.clipped) p.push(fig.info.clipped + " value" + (fig.info.clipped > 1 ? "s lie" : " lies") + " outside the axis range.");
    return p.join(" ");
  }
  function methodsText() {
    var T = res.test, p = [], s = state.set;
    if (res.tech) p.push("The " + plural(wVal(), 2) + " of each " + wRep() + (s.center === "median" ? " were summarized by their median" : " were averaged (mean)") + ", and these " + plural(s.center, 2) + " were used as single values for all statistics, so that n is the number of " + plural(wRep(), 2) + ", not of " + plural(wVal(), 2) + " (Lord et al., 2020).");
    else p.push("Statistics were calculated on " + plural(wRep(), 2) + " (" + nPhrase() + ").");
    if (res.log) p.push("Values were log₁₀-transformed; geometric means are reported." + (res.dropped ? " " + res.dropped + " values of zero or below were excluded." : ""));
    if (T.kind) {
      p.push("Groups were compared by " + (T.k === 2 ? "a two-sided " : "") + KIND[T.kind] + (T.design === "paired" ? ", matched by experiment" : "") + (T.post ? ", followed by " + postName(T) + (s.cmp === "ctrl" ? " of each group against " + gName(res.ctrl) : " of all pairs") : "") + "; p < 0.05 was considered significant.");
      if (T.left.length) p.push(cap(plural("experiment", T.left.length)) + " " + T.left.join(", ") + " lacked at least one group and " + (T.left.length > 1 ? "were" : "was") + " not used in the test.");
    }
    p.push("Figure and statistics: labmate.tools SuperPlot & Dot Plot Maker (" + S.ALGO + ").");
    return p.join(" ");
  }

  // ---------------------------------------------------------------- exports
  function csvCell(v) { var s = v == null ? "" : typeof v === "number" ? (isFinite(v) ? String(+v.toPrecision(8)) : "") : String(v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
  function csvBlob(rows) { return new Blob(["\ufeff" + rows.map(function (r) { return r.map(csvCell).join(","); }).join("\r\n") + "\r\n"], { type: "text/csv;charset=utf-8" }); }
  function download(name, blob) { var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500); }
  function stem() { var d = new Date(); return "superplot_" + d.getFullYear() + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0"); }
  function statRows() {
    var r2 = function (v, i) { return v ? v[i] : null; }, T = res.test;
    var rows = [["group", "n", "values", res.log ? "geometric_mean" : "mean", "sd_low", "sd_high", "sem_low", "sem_high", "ci95_low", "ci95_high"]];
    res.groups.forEach(function (g) { var x = g.sum; rows.push([gName(g.name), g.n, g.nObs, x.mean, r2(x.sd, 0), r2(x.sd, 1), r2(x.sem, 0), r2(x.sem, 1), r2(x.ci, 0), r2(x.ci, 1)]); });
    if (T.kind) {
      rows.push([]); rows.push(["test", KIND[T.kind], T.omni ? omniText(T.omni) : "", T.omni ? T.omni.p : ""]);
      if (T.post) rows.push(["comparisons", postName(T)]);
      rows.push([]); rows.push(["comparison", res.log ? "ratio" : "difference", "statistic", "p" + (T.post ? "_corrected" : "")]);
      T.pairs.forEach(function (q) { rows.push([gName(q.a) + " vs " + gName(q.b), res.log ? q.ratio : q.diff, statText(q), q.pAdj]); });
    }
    return rows;
  }
  function meanRows() {
    if (!res.hasRep) return [["group", "value"]].concat([].concat.apply([], res.groups.map(function (g) { return g.units.map(function (u) { return [gName(g.name), u.v]; }); })));
    return [["experiment"].concat(res.groups.map(function (g) { return gName(g.name) + " (" + state.set.center + ")"; }), res.groups.map(function (g) { return gName(g.name) + " (values)"; }))].concat(res.reps.map(function (r) {
      var u = res.groups.map(function (g) { return g.units.filter(function (x) { return x.rep === r; })[0]; });
      return [r].concat(u.map(function (x) { return x ? x.v : null; }), u.map(function (x) { return x ? x.n : 0; }));
    }));
  }
  function svgText() { return '<?xml version="1.0" encoding="UTF-8"?>\n' + V.draw(res, drawOpts()).svg; }
  function pngBlob(dpi) {
    return new Promise(function (ok, no) {
      var o = drawOpts(), w = Math.round(o.w / 25.4 * dpi), h = Math.round(o.h / 25.4 * dpi);
      var svg = V.draw(res, o).svg.replace(/ width="[^"]+" height="[^"]+"/, ' width="' + w + '" height="' + h + '"'), url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" })), img = new Image();
      img.onerror = no;
      img.onload = function () {
        var c = document.createElement("canvas"); c.width = w; c.height = h;
        c.getContext("2d").drawImage(img, 0, 0, w, h); URL.revokeObjectURL(url);
        c.toBlob(function (b) { if (!b) return no(new Error("png")); b.arrayBuffer().then(function (a) { ok(new Blob([V.pngDpi(new Uint8Array(a), dpi)], { type: "image/png" })); }, no); }, "image/png");
      };
      img.src = url;
    });
  }
  function record() { var s = JSON.parse(JSON.stringify(state)); return { tool: "labmate.tools/superplot", algo: S.ALGO, saved: new Date().toISOString(), state: s, results: res ? { groups: res.groups.map(function (g) { return { group: g.name, n: g.n, mean: g.sum.mean }; }), test: res.test.kind, p: res.test.pairs.map(function (q) { return { a: q.a, b: q.b, p: q.pAdj }; }) } : null }; }
  function openRecord(r, name) {
    if (!r || r.tool !== "labmate.tools/superplot" || !r.state) { msgs = [{ t: name + ": not a record from this tool." }]; return; }
    state = clean(r.state); msgs = null; parse();
  }
  function flash(t) { $("copied").textContent = t; setTimeout(function () { $("copied").textContent = ""; }, 2000); }

  // ---------------------------------------------------------------- events
  function on(id, ev, fn) { $(id).addEventListener(ev, fn); }
  function segOn(id, fn) { on(id, "click", function (e) { var b = e.target.closest("button[data-v]"); if (b && !b.disabled) { fn(b.getAttribute("data-v")); render(); } }); }
  function files(list) { var f = list && list[0]; if (f) readFile(f); }
  on("fileIn", "change", function (e) { var l = Array.prototype.slice.call(e.target.files || []); e.target.value = ""; files(l); });
  ["dragenter", "dragover"].forEach(function (t) { on("drop", t, function (e) { e.preventDefault(); $("drop").classList.add("is-over"); }); });
  ["dragleave", "drop"].forEach(function (t) { on("drop", t, function (e) { e.preventDefault(); $("drop").classList.remove("is-over"); }); });
  on("drop", "drop", function (e) { files(e.dataTransfer.files); });
  var tt = null;
  on("table", "input", function () {
    clearTimeout(tt); tt = setTimeout(function () {
      var t = $("table").value, was = grid.length ? grid[0].join("\t") : null;
      var g = S.trimGrid(E.textGrid(t)), same = g.length && g[0].join("\t") === was; // a corrected number keeps names and settings
      sheets = null;
      if (same) { state.text = t; parse(); } else setText(t, "");
      touched(); render();
    }, 200);
  });
  on("example", "click", loadExample);
  on("clear", "click", function () { var f = state.fig; state = fresh(); f.ylab = f.title = f.ymin = f.ymax = ""; state.fig = f; grid = []; det = data = res = null; msgs = null; sheets = null; $("table").value = ""; render(); });
  on("sheetSel", "change", function () { sheets.cur = +$("sheetSel").value; var s = sheets.list[sheets.cur], keep = sheets; setText(gridText(s.grid), sheets.file + " · " + s.name); sheets = keep; render(); });
  segOn("layoutSeg", function (v) {
    var m = state.map; if (m.layout === v) return; m.layout = v;
    if (v === "long" && (m.cols.g < 0 || m.cols.v < 0)) { var w = grid[0].length; m.cols = { g: 0, v: Math.min(1, w - 1), r: w > 2 ? 2 : -1 }; }
    data = S.toRows(grid, det, m); touched();
  });
  function remap() { data = S.toRows(grid, det, state.map); touched(); render(); }
  on("colG", "change", function () { state.map.cols.g = +$("colG").value; remap(); });
  on("colV", "change", function () { state.map.cols.v = +$("colV").value; if (state.map.header) state.fig.ylab = det.names[state.map.cols.v]; remap(); });
  on("colR", "change", function () { state.map.cols.r = +$("colR").value; remap(); });
  on("repSel", "change", function () { state.map.rep = +$("repSel").value; remap(); });
  on("headChk", "change", function () { state.map.header = $("headChk").checked; remap(); });

  on("grpRows", "click", function (e) {
    var b = e.target.closest("[data-mv]"); if (!b) return;
    var g = b.closest("tr").getAttribute("data-g"), o = res.all.slice(), i = o.indexOf(g), j = i + +b.getAttribute("data-mv");
    if (j < 0 || j >= o.length) return;
    o[i] = o[j]; o[j] = g; state.order = o; if (!state.ctrl) state.ctrl = res.ctrl; render();
  });
  on("grpRows", "input", function (e) {
    var t = e.target, tr = t.closest("tr"), g = tr && tr.getAttribute("data-g"); if (!g) return;
    if (t.hasAttribute("data-gname")) { state.names[g] = t.value; render(); }
    else if (t.hasAttribute("data-gcol")) { state.gcol[g] = t.value; renderFigure(); save(); }
  });
  on("grpRows", "change", function (e) {
    var t = e.target, g = t.closest("tr").getAttribute("data-g");
    if (t.hasAttribute("data-ctrl")) { state.ctrl = g; render(); }
    else if (t.hasAttribute("data-show")) { if (t.checked) delete state.hidden[g]; else state.hidden[g] = 1; render(); }
  });
  on("grpRows", "focusout", function (e) { if (e.target.hasAttribute("data-gname")) setTimeout(function () { if (res && !(document.activeElement && document.activeElement.hasAttribute("data-gname"))) renderGroups(); }, 0); });
  on("repCols", "input", function (e) { var r = e.target.getAttribute("data-rcol"); if (r != null) { state.rcol[r] = e.target.value; renderFigure(); save(); } });
  on("repCols", "change", function () { render(); });

  segOn("typeSeg", function (v) { state.fig.type = v; Object.assign(state.fig, V.PRESET[v]); });
  ["err", "ann", "size", "color"].forEach(function (k) { segOn(k + "Seg", function (v) { if (k === "size" && v === "custom" && state.fig.size !== "custom") state.fig.w = state.fig.size; state.fig[k] = v; }); });
  ["scale", "center", "design", "spread", "test", "cmp"].forEach(function (k) { segOn(k + "Seg", function (v) { state.set[k] = v; if (k === "scale") { state.fig.ymin = state.fig.ymax = ""; } }); });
  on("palSel", "change", function () { state.fig.pal = $("palSel").value; state.gcol = {}; state.rcol = {}; render(); });
  [["wIn", "w"], ["hIn", "h"], ["fontIn", "font"], ["dotIn", "dot"], ["titleIn", "title"], ["ylabIn", "ylab"], ["yminIn", "ymin"], ["ymaxIn", "ymax"]].forEach(function (q) { on(q[0], "input", function () { state.fig[q[1]] = $(q[0]).value; render(); }); });
  [["ckVals", "vals"], ["ckMeans", "means"], ["ckLines", "lines"], ["ckLegend", "legend"], ["ckN", "nlab"], ["ckGrid", "grid"]].forEach(function (q) { on(q[0], "change", function () { state.fig[q[1]] = $(q[0]).checked; render(); }); });
  [["wordV", "value"], ["wordR", "rep"]].forEach(function (q) { on(q[0], "input", function () { state.words[q[1]] = $(q[0]).value; render(); }); });
  on("pairRows", "change", function (e) { var i = e.target.getAttribute("data-pair"); if (i != null) { state.show[pkey(res.test.pairs[+i])] = e.target.checked; render(); } });

  on("svg", "click", function () { if (fig) download(stem() + ".svg", new Blob([svgText()], { type: "image/svg+xml" })); });
  [["png", 600], ["png300", 300]].forEach(function (q) { on(q[0], "click", function () { if (fig) pngBlob(q[1]).then(function (b) { download(stem() + "_" + q[1] + "dpi.png", b); }, function () { flash("The PNG could not be made; use the SVG"); }); }); });
  on("copyPng", "click", function () {
    if (!fig) return;
    if (!navigator.clipboard || !window.ClipboardItem) { flash("This browser can't copy images; use PNG"); return; }
    navigator.clipboard.write([new ClipboardItem({ "image/png": pngBlob(300) })]).then(function () { flash("Figure copied"); }, function () { flash("Copy failed; use PNG"); });
  });
  on("csvStats", "click", function () { if (res) download(stem() + "_statistics.csv", csvBlob(statRows())); });
  on("csvMeans", "click", function () { if (res) download(stem() + "_n-values.csv", csvBlob(meanRows())); });
  on("json", "click", function () { if (res) download(stem() + ".superplot.json", new Blob([JSON.stringify(record(), null, 1)], { type: "application/json" })); });
  [["copyLegend", legendText], ["copyMethods", methodsText]].forEach(function (q) { on(q[0], "click", function () { if (res) LM.copy(q[1](), function (ok) { flash(ok ? "Copied" : "Copy failed"); }); }); });

  // ---------------------------------------------------------------- data sent by another tool
  // {from, ylab, value, rep, ctrl, log, design, rows: [[group, value, experiment or ""], ...]}
  function receive(d) {
    if (!d || !Array.isArray(d.rows) || !d.rows.length) return false;
    var c = function (x) { return String(x == null ? "" : x).replace(/[\t\r\n"]+/g, " ").trim(); }, rep = d.rows.some(function (r) { return c(r[2]); });
    state = fresh(); sheets = null;
    setText("Group\t" + (c(d.ylab) || "Value") + (rep ? "\tExperiment" : "") + "\n" + d.rows.map(function (r) { return c(r[0]) + "\t" + r[1] + (rep ? "\t" + c(r[2]) : ""); }).join("\n"), "from " + c(d.from));
    state.map = { layout: "long", header: true, cols: { g: 0, v: 1, r: rep ? 2 : -1 }, rep: -1 }; data = S.toRows(grid, det, state.map);
    state.fig.ylab = c(d.ylab); state.words = { value: c(d.value), rep: c(d.rep) }; state.ctrl = c(d.ctrl);
    if (d.log) state.set.scale = "log";
    if (d.design) state.set.design = d.design;
    if (!S.analyse(data.rows, {}).tech) { state.fig.type = "dots"; Object.assign(state.fig, V.PRESET.dots); }
    return true;
  }
  var inbound = window.LMH && window.LMH.take("superplot"), got = receive(inbound);

  if (window.LMT_SP_TEST) window.LMT_SP_TEST.api = { res: function () { return res; }, state: function () { return state; }, svg: svgText, legend: legendText, methods: methodsText, statRows: statRows, meanRows: meanRows, record: record };
  if (got) { render(); setTimeout(function () { window.LMH.note(data.rows.length + " values from " + inbound.from + ". " + (inbound.note || ""), document.querySelector(".lm-page")); }, 0); }
  else if (firstVisit) loadExample();
  else { parse(); render(); }
})();
