"""問題データ(content/kansai-kaigo-vi.json)から、検索で見つかるベトナム語の読み物ページ vi/*.html と sitemap.xml を作る。
使い方: リポジトリの直下で python3 tools/build_pages.py"""
import html, json, pathlib, re

ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE = "https://ennoko.github.io/genba-kotoba/"
STATS = '<script data-goatcounter="https://genba-kotoba.goatcounter.com/count" async src="https://gc.zgo.at/count.js"></script>'
DATA = json.loads((ROOT / "content" / "kansai-kaigo-vi.json").read_text(encoding="utf-8"))
QUESTIONS = {q["id"]: q for q in DATA["questions"] if q["status"] != "hold"}
esc = html.escape

# (方言, 標準語, ベトナム語の意味, 例文の問題番号)。意味は各問題の notes / explanation に合わせる
WORDS = [
    ("しんどい", "体がつらい、だるい", "mệt, khó chịu trong người (nay toàn quốc cũng dùng)", "1-4"),
    ("えらい ①", "疲れた、つらい", "mệt (không phải “giỏi, vĩ đại”)", "11-1"),
    ("えらい ②", "とても", "rất, quá", "2-3"),
    ("かなわん", "たまらない、つらい", "chịu không nổi", "13-1"),
    ("あかん", "だめ", "không được", "13-3"),
    ("〜なあかん", "〜なければならない", "phải ~", "16-3"),
    ("〜へん", "〜ない", "không ~", "9-5"),
    ("よう〜へん", "〜できない", "không ~ được (không phải “hay ~”)", "13-4"),
    ("あらへん", "ない", "không có", "15-4"),
    ("かまへん", "構わない、大丈夫", "không sao", "1-5"),
    ("〜ねん", "〜んだ", "đuôi câu để giải thích, nhấn mạnh", "12-2"),
    ("〜んちゃう?", "〜んじゃない?", "chẳng phải là ~ sao?", "2-4"),
    ("〜んといて", "〜ないで", "đừng ~", "16-4"),
    ("なんや", "なんだか", "không hiểu sao (ở câu này không phải là hỏi “cái gì?”)", "12-3"),
    ("はよ", "早く", "nhanh lên; sớm", "3-2"),
    ("こける", "転ぶ", "ngã (toàn quốc cũng dùng)", "11-2"),
    ("なおす", "しまう、片付ける", "cất đi (ở đây không phải “sửa”)", "20-2"),
    ("ほかす", "捨てる", "vứt đi", "20-3"),
    ("ぬくい", "温かい", "ấm", "5-5"),
    ("ほな", "それじゃ", "vậy thì", "11-4"),
    ("おおきに", "ありがとう", "cảm ơn", "11-5"),
]

PAGES = [
    {
        "file": "tieng-kansai-kaigo.html",
        "title": "Tiếng Kansai trong kaigo: 20 từ nên biết và nghĩa tiếng Việt",
        "desc": "しんどい, えらい, あかん, かなわん… nghĩa là gì? Bảng từ tiếng Kansai (Osaka, Kyoto, Kobe) dùng trong công việc kaigo, có câu ví dụ và giải thích tiếng Việt. Miễn phí.",
        "intro": "Ông bà ở Osaka, Kyoto, Kobe thường nói tiếng Kansai, khác với tiếng Nhật trong sách. Dưới đây là 20 từ có thể gặp khi làm kaigo (từ えらい có 2 nghĩa), kèm tiếng Nhật chuẩn, nghĩa tiếng Việt và một câu ví dụ.",
        "ja": "介護の仕事で聞く関西弁20語の意味(ベトナム語の説明つき)",
        "words": True,
    },
    {
        "file": "dau-met-kho-chiu.html",
        "title": "Khi người cao tuổi nói đau, mệt bằng tiếng Kansai: nghĩa và việc cần làm",
        "desc": "「しんどいわ」「腰が痛うて、かなわんわ」「もどしそうや」… Các câu tiếng Kansai về đau, mệt, khó chịu trong kaigo: nghĩa tiếng Việt và việc cần làm ngay.",
        "intro": "Đây là những câu cần hiểu đúng nhất, vì có thể là dấu hiệu sức khỏe thay đổi. Mỗi câu có tiếng Nhật chuẩn, nghĩa tiếng Việt và việc cần làm.",
        "ja": "体調や痛みを訴える関西弁の意味と、次にすること",
        "groups": [
            ("Khó thở, choáng, buồn nôn", ["15-5", "9-3", "12-3", "8-3"]),
            ("Mệt, sốt, ớn lạnh", ["1-4", "11-1", "12-1", "12-2", "12-4"]),
            ("Đau", ["13-1", "13-2", "13-3", "13-4", "10-2", "4-3", "13-5"]),
            ("Nói “không sao”", ["12-5"]),
        ],
    },
    {
        "file": "an-uong-di-ve-sinh.html",
        "title": "Tiếng Kansai khi hỗ trợ ăn uống và đi vệ sinh trong kaigo",
        "desc": "「トイレ行きたいねん」「おしっこ、出えへんねん」「喉につっかえるねん」… Các câu tiếng Kansai trong bữa ăn và khi đi vệ sinh: nghĩa tiếng Việt và việc cần làm.",
        "intro": "Bữa ăn và đi vệ sinh là hai việc diễn ra mỗi ngày. Dưới đây là những câu tiếng Kansai có thể gặp, kèm nghĩa tiếng Việt và việc cần làm.",
        "ja": "食事とトイレの介助で聞く関西弁の意味と、次にすること",
        "groups": [
            ("Đi vệ sinh", ["3-1", "3-2", "3-3", "3-4", "3-5"]),
            ("Phát bữa ăn", ["5-1", "5-2", "5-3", "5-4", "5-5"]),
            ("Trong bữa ăn", ["6-1", "6-2", "6-3", "6-4", "6-5"]),
        ],
    },
]

CSS = """.vp{max-width:760px}.vp h1{font-size:clamp(22px,5vw,30px);line-height:1.3;margin:0}.vp h2{margin-top:28px}
.q{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px 16px;margin:0 0 12px}
.q .say{font-size:21px;margin:0}.q p{margin:4px 0 0}.q .std{color:var(--mute);font-size:15px}.q .m{font-weight:700}
.q .sc{margin:0 0 4px;font-size:13px;color:var(--mute)}.q .ex2{font-size:15px}.top a,.foot a,.more a{display:inline-block;padding:8px 0}
.q .act{margin-top:10px;font-size:15px}.go{display:block;text-align:center;text-decoration:none;background:var(--btn);color:#fff;font-weight:700;border-radius:12px;padding:14px 18px;margin:20px 0}
.more{list-style:none;padding:0}.more a,.foot a{color:var(--mt)}.top a{color:#fff}"""


SCENES = {s["id"]: s["nameSub"] for s in DATA["scenes"]}
# 語のページでも行動を必ず出す問題(safety の問題に加えて)
ALWAYS_ACT = {"1-5", "9-5", "15-4"}


def scene(q):
    return f'<p class="sc">Tình huống: {esc(SCENES[q["scene"]])}</p>'


def explain(q):
    e = q["explanation"]
    e = e[e.index("「"):] if "「" in e else e  # 先頭の訳文は answerVi と重なるので省く
    mark = re.sub(r"「[^」]*」", lambda m: f'<span lang="ja">{m[0]}</span>', esc(e))
    return f'<p class="ex2"><b>Giải thích:</b> {mark}</p>'


def ja(text):
    return f'<span lang="ja">{esc(text)}</span>'


def act(q):
    return f'<div class="act"><p><b>Việc cần làm:</b> {esc(q["actionVi"])}</p></div>' if q.get("actionVi") else ""


def card(q):
    return (f'<article class="q">{scene(q)}<p class="say" lang="ja">{esc(q["prompt"])}</p>'
            f'<p class="std">Tiếng Nhật chuẩn: {ja(q["answer"])}</p>'
            f'<p class="m">{esc(q["answerVi"])}</p>{explain(q)}{act(q)}</article>')


def word(w, std, vi, qid):
    q = QUESTIONS[qid]
    todo = act(q) if q["safety"] or qid in ALWAYS_ACT else ""
    return (f'<article class="q"><p class="say" lang="ja">{esc(w)}</p>'
            f'<p class="m">{esc(vi)}</p><p class="std">Tiếng Nhật chuẩn: {ja(std)}</p>'
            f'<p>Ví dụ: {ja("「" + q["prompt"] + "」")}<br>→ {esc(q["answerVi"])}</p>{todo}</article>')


def page(p):
    if p.get("words"):
        body = "\n".join(word(*w) for w in WORDS)
    else:
        body = "\n".join(f"<h2>{esc(name)}</h2>\n" + "\n".join(card(QUESTIONS[i]) for i in ids) for name, ids in p["groups"])
    others = "".join(f'<li><a href="{o["file"]}">{esc(o["title"])}</a></li>' for o in PAGES if o is not p)
    url = SITE + "vi/" + p["file"]
    go = '<a class="go" href="../?s=web">Luyện bằng bài trắc nghiệm 3 lựa chọn (miễn phí, không cần đăng ký)</a>'
    return f"""<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(p["title"])}</title>
<meta name="description" content="{esc(p["desc"])}">
<link rel="canonical" href="{url}">
<meta property="og:type" content="article">
<meta property="og:title" content="{esc(p["title"])}">
<meta property="og:description" content="{esc(p["desc"])}">
<meta property="og:url" content="{url}">
<meta property="og:locale" content="vi_VN">
<link rel="stylesheet" href="../style.css">
<style>{CSS}</style>
{STATS}
</head>
<body>
<header class="top"><div class="wrap vp"><p class="sub"><a href="../?s=web" lang="ja">現場ことば</a></p><h1>{esc(p["title"])}</h1><p class="sub" lang="ja">{esc(p["ja"])}</p></div></header>
<div class="notice" role="note"><div class="wrap vp"><strong>Do AI tạo và một AI khác kiểm tra, chưa có người xác nhận, nên có thể có chỗ sai. Không thay thế phán đoán chuyên môn.</strong> <span lang="ja">AIが作成・人は未確認。介護・医療の判断の代わりにはなりません。</span></div></div>
<main class="wrap vp">
<p>{esc(p["intro"])}</p>
<div class="safe"><b>Khi thấy sức khỏe thay đổi, nhất định phải báo cho điều dưỡng hoặc trưởng ca.</b><span>Ở nơi làm việc, hãy ưu tiên quy định của cơ sở và chỉ dẫn của điều dưỡng, trưởng ca. Khi bạn nói về an toàn, hãy dùng tiếng Nhật chuẩn.</span></div>
{go}
{body}
{go}
<h2>Xem thêm</h2>
<ul class="more">{others}</ul>
</main>
<footer class="foot"><div class="wrap vp"><p>Trang này dùng GoatCounter (không dùng cookie) để thống kê lượt xem, nguồn truy cập, loại trình duyệt, kích thước màn hình và quốc gia hoặc khu vực ước tính. GoatCounter và GitHub cũng nhận thông tin kết nối như địa chỉ IP. Chi tiết ở mục “Về trang này, quyền riêng tư” cuối <a href="../?s=web">trang trắc nghiệm</a>. Nếu thấy chỗ sai, hãy bấm “Báo sai” sau khi trả lời câu hỏi.</p></div></footer>
</body>
</html>
"""


def main():
    out = ROOT / "vi"
    out.mkdir(exist_ok=True)
    for p in PAGES:
        (out / p["file"]).write_text(page(p), encoding="utf-8")
    urls = [SITE] + [SITE + "vi/" + p["file"] for p in PAGES]
    (ROOT / "sitemap.xml").write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + "".join(f"  <url><loc>{u}</loc></url>\n" for u in urls) + "</urlset>\n", encoding="utf-8")


if __name__ == "__main__":
    main()
