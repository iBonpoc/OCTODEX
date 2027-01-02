// Письма: шаблоны supabase/templates/*.html (код входа) — каждый тег со стилем и текстом.
module.exports = (ctx) => {
  const { L } = ctx;
  const { fs, path, REPO } = L;
  const dir = path.join(REPO, "supabase/templates");
  const rows = [];
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".html")))
    fs.readFileSync(path.join(dir, file), "utf8").split("\n").forEach((ln, i) => {
      const m = ln.match(/^\s*<(\w+)([^>]*)>(.*?)(<\/\1>)?\s*$/);
      if (!m) return;
      const style = (m[2].match(/style="([^"]*)"/) || [])[1] || "";
      rows.push({ вид: "письмо", файл: "supabase/templates/" + file, строка: i + 1, зона: "клиенту (письмо)", экран_или_окно: "письмо с кодом входа", компонент: "<" + m[1] + ">", вариант_размер: style || "по умолчанию почты", общий_свой: "свой HTML", токены: "", числа_руками: style, надпись: m[3].replace(/<[^>]+>/g, ""), осмотрено: "разбор кода" });
    });
  ctx.letters = rows;
  ctx.write("letters.csv", rows);
};
