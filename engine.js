/* 現場ことば クイズの仕組み(engine)
 * 問題データ(content/*.json)とは分けてあり、別の「業種×地域」のデータを渡せばそのまま使える。
 * 仕組み: 出題 → 答え合わせ → 解説 → 報告 → 記録(この端末の中だけ)
 */
{
  const $ = (s) => document.querySelector(s);
  const app = $("#app");
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const STATUS = {
    unchecked: { ja: "未確認", vi: "Chưa kiểm tra", note: "AIが作っただけです", noteVi: "Chỉ do AI tạo, chưa kiểm tra." },
    ai_checked: { ja: "AIチェック済み", vi: "AI đã kiểm tra", note: "別のAIの検査を通りました。人はまだ確認していません", noteVi: "Chưa có người xác nhận." },
    verified: { ja: "確認済み", vi: "Đã xác nhận", note: "人が確認しました", noteVi: "Đã có người xác nhận." },
  };

  let C = null;            // 問題データ
  let rec = {};            // 記録 {questionId: {ok:bool, n:回数}}
  let run = null;          // 今の出題 {scene, list, i, right}
  let recKey = "";

  const load = () => { try { rec = JSON.parse(localStorage.getItem(recKey) || "{}") || {}; } catch { rec = {}; } };
  const save = () => { try { localStorage.setItem(recKey, JSON.stringify(rec)); } catch {} };

  /* 利用状況の計測(公開版で window.STATS_ON のときだけ)。Cookieは使わず、名前や答えの中身は送らない。
   * 数えるもの: 初めて開いた / 初めて問題を始めた / 初めて1問目・3問目に答えた / 初めて1場面を解き終えた / 5場面を解き終えた / 別の日にまた来た / どこから来たか(?s=) / 感想ボタン */
  const ls = { get: (k) => { try { return localStorage.getItem(recKey + ":" + k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(recKey + ":" + k, v); } catch {} } };
  function track(name, tries = 0) {
    if (!window.STATS_ON) return;
    const g = window.goatcounter;
    if (g && g.count) { try { g.count({ path: "ev-" + name, title: name, event: true }); } catch {} return; }
    if (tries < 20) setTimeout(() => track(name, tries + 1), 500);   // 計測の読み込みを待つ
  }
  function trackOnce(name) { if (!window.STATS_ON || ls.get("ev:" + name)) return; ls.set("ev:" + name, "1"); track(name); }
  function trackVisit() {
    const src = (new URLSearchParams(location.search).get("s") || "").toLowerCase();
    if (/^[a-z]{1,10}$/.test(src)) trackOnce("src-" + src);
    trackOnce("visit");
    const today = new Date().toLocaleDateString("sv-SE"), first = ls.get("day1");
    if (!first) ls.set("day1", today); else if (first !== today) trackOnce("return");
  }
  function trackSceneDone(sceneId) {
    let done = []; try { done = JSON.parse(ls.get("scenesDone") || "[]"); } catch {}
    if (!done.includes(sceneId)) { done.push(sceneId); ls.set("scenesDone", JSON.stringify(done)); }
    trackOnce("scene-done");
    if (done.length >= 5) trackOnce("scenes-5");
  }
  const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const playable = (q) => q.status !== "hold";   // 人の確認待ち(hold)は出題しない
  const sceneQs = (id) => C.questions.filter((q) => q.scene === id && playable(q));

  const notice = (on) => { const n = document.getElementById("notice"); if (n) n.hidden = !on; document.body.classList.toggle("quiz", !on); };
  function home() {
    run = null; notice(true);
    const total = C.questions.filter(playable).length;
    const done = C.questions.filter((q) => playable(q) && rec[q.id]?.ok).length;
    app.innerHTML = `
      <p class="how">利用者さんの言葉を読んで、意味を3つから選びます。1場面5問・約2分。<span lang="vi">Đọc câu người cao tuổi nói, chọn nghĩa đúng trong 3 đáp án. Mỗi tình huống 5 câu, khoảng 2 phút.</span></p>
      ${resume()}
      <details class="safe"><summary><b>⚠ 体調の変化に気づいたら、必ず看護師・リーダーへ</b> <span lang="vi" class="small">Thấy sức khỏe thay đổi → nhất định báo điều dưỡng, trưởng ca</span></summary><p><b>安全に関わる言葉:自分が話すときは標準語で(だれにでも通じるため)。利用者さんや同僚が方言で言う「あかん」「しんどい」などは、方言のまま聞き取り、意味と次にすることを覚えましょう。体調の変化に気づいたら、必ず看護師またはリーダーに伝えてください。</b><span lang="vi">Khi bạn nói về an toàn, hãy dùng tiếng Nhật chuẩn (ai cũng hiểu). Những câu tiếng địa phương như 「あかん」「しんどい」 do người cao tuổi hoặc đồng nghiệp nói, hãy học để nghe hiểu, nhớ nghĩa và việc cần làm. Khi thấy sức khỏe thay đổi, nhất định phải báo cho điều dưỡng hoặc trưởng ca.</span></p></details>
      <h2>場面をえらぶ <span lang="vi" class="small">Chọn tình huống</span></h2>
      <p class="lead">正解した問題 ${done} / ${total}。<span class="hi">●</span> は聞きのがすと体調の変化や事故につながりやすい場面です。●以外の場面にも、安全・体調の問題(⚠)があります。<span lang="vi" class="vline"><span class="hi">●</span> = tình huống mà nếu nghe sót thì dễ dẫn đến thay đổi sức khỏe, tai nạn. Ở các tình huống khác cũng có câu về an toàn, sức khỏe (⚠).</span></p>
      <div class="grid">${C.scenes.map((s) => {
        const qs = sceneQs(s.id); const ok = qs.filter((q) => rec[q.id]?.ok).length;
        return `<button class="scene" data-s="${s.id}">
          <b>${s.priority === "high" ? '<span class="hi">● </span>' : ""}${s.id}. ${esc(s.name)}</b>
          <span class="vi" lang="vi">${esc(s.nameSub)}</span>
          <span class="meta"><span class="bar"><i style="width:${qs.length ? (ok / qs.length) * 100 : 0}%"></i></span>${ok}/${qs.length}</span>
        </button>`;
      }).join("")}</div>`;
    app.querySelectorAll(".scene,.wide").forEach((b) => b.addEventListener("click", () => start(+b.dataset.s)));
  }

  function resume() {
    let last = 0; try { last = +localStorage.getItem(recKey + ":last") || 0; } catch {}
    if (!last) { const f = C.scenes[0]; return `<button class="primary wide big" data-s="${f.id}">▶ はじめる:${f.id}. ${esc(f.name)} <span lang="vi">/ Bắt đầu: ${esc(f.nameSub)}</span></button>`; }
    const s = C.scenes.find((x) => x.id === last); if (!s) return "";
    const ok = sceneQs(s.id).every((q) => rec[q.id]?.ok);
    const t = ok ? C.scenes.find((x) => x.id === s.id + 1) || s : s;
    return `<button class="primary wide big" data-s="${t.id}">▶ 続きから:${t.id}. ${esc(t.name)} <span lang="vi">/ Tiếp tục: ${esc(t.nameSub)}</span></button>`;
  }

  function start(sceneId, only) {
    const all = sceneQs(sceneId);
    run = { scene: C.scenes.find((s) => s.id === sceneId), list: only ? all.filter((q) => only.includes(q.id)) : all, i: 0, right: 0, wrong: [] };
    try { localStorage.setItem(recKey + ":last", String(sceneId)); } catch {}
    notice(false); trackOnce("start");
    show();
    window.scrollTo({ top: 0 });
  }

  function show() {
    const q = run.list[run.i];
    const st = STATUS[q.status] || STATUS.unchecked;
    const vi = q.distractorsVi || [];
    const opts = shuffle([{ ja: q.answer, vi: q.answerVi, ok: true }, ...q.distractors.map((d, k) => ({ ja: d, vi: vi[k] }))]);
    app.innerHTML = `
      <div class="qhead"><span>${run.scene.id}. ${esc(run.scene.name)} ・ ${run.i + 1} / ${run.list.length}</span>
        <span class="badge s-${esc(q.status)}" title="${esc(st.note)}">${st.ja}${q.status === "ai_checked" ? "・人は未確認" : ""}</span></div>
      <section class="card">
        <p class="who">${esc(C.speakerLabel)}</p>
        ${q.safety ? `<p class="safepre">⚠ ${esc(C.safetyLabel)} / <span lang="vi">${esc(C.safetyLabelSub)}</span></p>` : ""}
        <p class="say">「${esc(q.prompt)}」</p>
        <p class="ask">${esc(C.questionLabel)}<span lang="vi">${esc(C.questionLabelSub)}</span></p>
        <div class="choices">${opts.map((o, k) => `<button class="choice" data-k="${k}"><span class="mk"></span><span class="cja">${esc(o.ja)}</span>${o.vi ? `<span class="cvi" lang="vi">${esc(o.vi)}</span>` : ""}</button>`).join("")}</div>
        <div id="after"></div>
      </section>
      <div class="row"><button class="link" id="back">← 場面の一覧へ / <span lang="vi">Danh sách</span></button></div>`;
    $("#back").addEventListener("click", home);
    app.querySelectorAll(".choice").forEach((b) => b.addEventListener("click", () => answer(q, opts, +b.dataset.k)));
  }

  function answer(q, opts, k) {
    const ok = !!opts[k].ok;
    if (ok) run.right++; else run.wrong.push(q);
    rec[q.id] = { ok: ok || !!rec[q.id]?.ok, n: (rec[q.id]?.n || 0) + 1 };
    save();
    app.querySelectorAll(".choice").forEach((b, j) => {
      b.disabled = true;
      if (opts[j].ok) { b.classList.add("right"); b.querySelector(".mk").textContent = "✓ "; }
      else if (j === k) { b.classList.add("wrong"); b.querySelector(".mk").textContent = "✗ "; }
    });
    const last = run.i === run.list.length - 1;
    $("#after").innerHTML = `
      <p class="result ${ok ? "ok" : "ng"}">${ok ? "正解! / Đúng rồi!" : "ちがいます / Chưa đúng"}</p>
      ${ok ? "" : `<p class="yours">あなたの答え / <span lang="vi">Bạn chọn</span>:✗ ${esc(opts[k].ja)}</p>`}
      ${q.safety ? `<div class="safetag"><p><b>⚠ ${esc(C.safetyLabel)}</b>:意味と次にすることを覚えましょう。まだ人が確認していない問題です。現場では施設のやり方と看護師・リーダーの指示を優先してください。<span lang="vi">Nhớ kỹ nghĩa và việc cần làm. Câu này chưa có người xác nhận. Ở nơi làm việc, hãy ưu tiên quy định của cơ sở và chỉ dẫn của điều dưỡng, trưởng ca.</span></p></div>` : ""}
      <div class="ex">
        <h3>意味 / <span lang="vi">Nghĩa</span></h3><p class="mean">${esc(q.answer)}</p>${q.answerVi ? `<p class="meanvi" lang="vi">${esc(q.answerVi)}</p>` : ""}
        ${q.action ? `<h3>次にすること / <span lang="vi">Việc cần làm</span></h3><div class="act"><p>${esc(q.action)}</p>${q.actionVi ? `<p class="avi" lang="vi">${esc(q.actionVi)}</p>` : ""}</div>` : ""}
        <h3 lang="vi">Giải thích bằng tiếng Việt</h3><p class="vi" lang="vi">${esc(q.explanation)}</p>
        <details class="jp"><summary>ことばの解説(日本語) / <span lang="vi">Giải thích bằng tiếng Nhật</span></summary><p>${esc(q.notes)}</p></details>
      </div>
      <div class="row"><button class="link" id="rep">この問題の違いを報告 / Báo sai</button></div>
      <div class="nextbar"><button class="primary" id="next">${last ? "結果を見る / Xem kết quả" : `次へ / Tiếp (${run.i + 2}/${run.list.length})`} →</button></div>`;
    $("#rep").addEventListener("click", () => openReport(q));
    $("#next").addEventListener("click", () => { if (last) finish(); else { run.i++; show(); window.scrollTo({ top: 0 }); app.querySelector(".choice")?.focus({ preventScroll: true }); } });
    $("#next").focus({ preventScroll: true });
    const n = run.i + 1; if (n === 1) trackOnce("q1"); if (n === 3) trackOnce("q3");
    app.querySelector(".choices").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  }

  function finish() {
    const next = C.scenes.find((s) => s.id === run.scene.id + 1);
    app.innerHTML = `
      <section class="card">
        <h2>${run.scene.id}. ${esc(run.scene.name)} おわり <span lang="vi" class="small">Xong</span></h2>
        <p class="score">${run.right} / ${run.list.length}${run.right === run.list.length ? " 🎉" : ""}</p>
        ${next ? `<button class="primary wide big" id="nx">▶ 次の場面:${esc(next.name)} <span lang="vi">/ Tiếp: ${esc(next.nameSub)}</span></button>` : ""}
        ${run.wrong.length ? `<p class="lead">まちがえた言葉 / <span lang="vi">Câu đã sai</span></p>
        <ul class="miss">${run.wrong.map((q) => `<li><b>「${esc(q.prompt)}」</b><br>→ ${esc(q.answer)}${q.answerVi ? `<br><span lang="vi" class="small">${esc(q.answerVi)}</span>` : ""}</li>`).join("")}</ul>
        <p class="lead">もう一度やると覚えやすくなります。<span lang="vi" class="vline">Làm lại sẽ dễ nhớ hơn.</span></p>` : `<p class="lead">全部正解です! <span lang="vi">Đúng hết rồi!</span></p>`}
        <div class="row">
          ${run.wrong.length ? `<button class="ghost" id="miss">まちがえた問題だけ / Chỉ câu sai</button>` : ""}
          <button class="ghost" id="again">もう一度 全部 / Làm lại tất cả</button>
        </div>
        ${window.STATS_ON && !ls.get("useful") ? `<div class="useful" id="useful"><p><b>この練習は、仕事で役に立ちそうですか?</b> <span lang="vi">Bài luyện này có giúp ích cho công việc của bạn không?</span></p>
          <div class="row"><button class="ghost" data-u="yes">はい / Có</button><button class="ghost" data-u="some">少し / Một chút</button><button class="ghost" data-u="no">いいえ / Không</button></div></div>` : ""}
        <div class="row"><button class="link" id="hm">← 場面の一覧へ / <span lang="vi">Danh sách</span></button></div>
      </section>`;
    const id = run.scene.id, missIds = run.wrong.map((q) => q.id);
    if (run.list.length === sceneQs(id).length) trackSceneDone(id);   // 「まちがえた問題だけ」の再挑戦は数えない
    app.querySelectorAll("#useful [data-u]").forEach((b) => b.addEventListener("click", () => {
      ls.set("useful", b.dataset.u); track("useful-" + b.dataset.u);
      $("#useful").innerHTML = `<p>ありがとうございます! <span lang="vi">Cảm ơn bạn!</span></p>`;
    }));
    $("#miss")?.addEventListener("click", () => start(id, missIds));
    $("#again").addEventListener("click", () => start(id));
    $("#nx")?.addEventListener("click", () => start(next.id));
    $("#hm").addEventListener("click", home);
    window.scrollTo({ top: 0 });
  }

  /* 報告フォーム:送り先は2通り
   * - window.REPORT_FORM = {action, fields} があれば Googleフォームへ送る(公開版)
   * - なければ Claude の非公開ページのデータ置き場に保存する(デモ版) */
  async function sendReport(data) {
    const gf = window.REPORT_FORM;
    const timeout = (ms) => new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms));
    if (gf && gf.action && gf.fields) {
      const vals = { qid: data.questionId, prompt: data.prompt, part: data.partLabel, fix: data.fix, note: data.note, version: data.contentId + " " + data.contentVersion };
      const body = new URLSearchParams();
      for (const [k, entry] of Object.entries(gf.fields)) body.append(entry, vals[k] ?? "");
      // Googleフォームは返事を読めない(no-cors)。通信が失敗したときだけエラーになる
      await Promise.race([fetch(gf.action, { method: "POST", mode: "no-cors", body }), timeout(15000)]);
      return;
    }
    const db = await Promise.race([window.claude?.use?.("db"), new Promise((r) => setTimeout(() => r(null), 10000))]);
    if (!db) throw new Error("no db");
    const rid = (crypto.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2)).replace(/-/g, "");
    await db.doc("reports/" + rid).set(data);
  }

  const dlg = $("#report");
  let repQ = null;
  const drafts = {};
  function openReport(q) {
    repQ = q;
    $("#rq").textContent = `${q.id}「${q.prompt}」`;
    const dr = drafts[q.id] || {}; $("#rfix").value = dr.fix || ""; $("#rnote").value = dr.note || ""; $("#rmsg").textContent = ""; $("#rpart").value = dr.part || "";
    $("#rsend").disabled = false;
    dlg.showModal();
  }
  dlg.addEventListener("close", () => { if (repQ) drafts[repQ.id] = { part: $("#rpart").value, fix: $("#rfix").value, note: $("#rnote").value }; });
  $("#rcancel").addEventListener("click", () => dlg.close());
  $("#rform").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fix = $("#rfix").value.trim();
    $("#rmsg").classList.remove("err");
    if (!$("#rpart").value) { $("#rmsg").textContent = "どこが違うか選んでください / Hãy chọn chỗ sai"; $("#rmsg").classList.add("err"); return; }
    const data = { contentId: C.id, contentVersion: C.version, questionId: repQ.id, prompt: repQ.prompt, part: $("#rpart").value, partLabel: $("#rpart").selectedOptions[0]?.textContent || "", fix, note: $("#rnote").value.trim(), at: new Date().toISOString() };
    $("#rsend").disabled = true;
    $("#rmsg").textContent = "送っています… / Đang gửi…";
    try {
      await sendReport(data);
      $("#rmsg").textContent = "ありがとうございます。送りました / Cảm ơn bạn. Đã gửi.";
      const sent = repQ; setTimeout(() => { delete drafts[sent.id]; }, 1300);
      setTimeout(() => dlg.close(), 1200);
    } catch {
      $("#rmsg").textContent = "送れませんでした。書いた内容は、このページを開いている間は残ります。時間をおいてもう一度試してください / Chưa gửi được. Nội dung được giữ khi trang còn mở. Hãy thử lại sau.";
      $("#rmsg").classList.add("err");
      $("#rsend").disabled = false;
    }
  });

  $("#homebtn").addEventListener("click", () => { if (!C) return; if (dlg.open) dlg.close(); home(); window.scrollTo({ top: 0 }); });

  fetch(window.QUIZ_CONTENT)
    .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then((data) => {
      C = data; recKey = "genba-quiz:" + C.id; load();
      if (window.STATS_ON) { const n = document.getElementById("statsnote"); if (n) n.hidden = false; trackVisit(); }
      $("#title").textContent = C.title; $("#subtitle").textContent = C.subtitle; $("#subtitlevi").textContent = C.subtitleSub || "";
      home();
    })
    .catch(() => { app.innerHTML = `<p>問題を読み込めませんでした。ページを開き直してください。<br><span lang="vi">Không tải được câu hỏi. Hãy mở lại trang.</span></p>`; });
}
