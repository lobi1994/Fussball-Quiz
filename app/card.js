/* Teilen-Bild am Spielende (PNG, 1080 x 1350), gezeichnet auf einem Canvas.
 * Solo:        { kind: "solo", points, rounds, record }
 * Mehrspieler: { kind: "multi", rounds, leben, rows: [{ name, score, place }] }  (score = Punkte bzw. Leben) */
(function () {
  const W = 1080, H = 1350;
  const C = { bg: "#0b1510", card: "#12211a", line: "#243a2e", field: "#4f7662", accent: "#b6f23a", text: "#eef5ee", muted: "#8fb09e" };
  const FONT = '-apple-system, "SF Pro Text", "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

  function font(ctx, size, weight) { ctx.font = `${weight || 500} ${size}px ${FONT}`; }
  /** Text mittig; wird bei Bedarf verkleinert, damit er in maxW passt. */
  function fit(ctx, txt, x, y, size, maxW, weight) {
    let s = size; font(ctx, s, weight);
    while (ctx.measureText(txt).width > maxW && s > 24) { s -= 2; font(ctx, s, weight); }
    ctx.fillText(txt, x, y);
  }
  function round(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  /** Pokal (gleiche Form wie das Symbol in der App), mittig bei cx, cy; size = Kantenlänge. */
  function trophy(ctx, cx, cy, size, color) {
    const k = size / 24;
    ctx.save(); ctx.translate(cx - 12 * k, cy - 12 * k); ctx.scale(k, k);
    ctx.strokeStyle = color; ctx.lineWidth = 1.8; ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.stroke(new Path2D("M7 4h10v5a5 5 0 0 1-10 0V4z"));
    ctx.stroke(new Path2D("M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3"));
    ctx.stroke(new Path2D("M12 14v4M8 21h8M10 18h4"));
    ctx.restore();
  }
  function label(ctx, txt, x, y, size) {
    ctx.fillStyle = C.muted; font(ctx, size || 30, 500); ctx.textAlign = "center";
    try { ctx.letterSpacing = "5px"; } catch (e) { /* ältere Browser: ohne Sperrung */ }
    ctx.fillText(txt.toUpperCase(), x, y);
    try { ctx.letterSpacing = "0px"; } catch (e) { /* egal */ }
  }
  const roundsText = n => n + (n === 1 ? " Runde" : " Runden");

  function solo(ctx, d) {
    label(ctx, "Fußball-Quiz", W / 2, 120);
    ctx.fillStyle = C.card; ctx.strokeStyle = C.field; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(W / 2, 330, 130, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    trophy(ctx, W / 2, 330, 150, C.accent);
    label(ctx, "Spiel vorbei", W / 2, 590, 34);
    ctx.fillStyle = C.accent; ctx.textAlign = "center"; fit(ctx, String(d.points), W / 2, 830, 280, 900, 500);
    ctx.fillStyle = C.text; font(ctx, 62, 500); ctx.fillText("Punkte", W / 2, 920);
    let y = 1010;
    if (d.record) {
      font(ctx, 44, 500); const t = "Neuer Rekord", w = ctx.measureText(t).width + 90;
      ctx.fillStyle = C.accent; round(ctx, W / 2 - w / 2, y - 55, w, 84, 42); ctx.fill();
      ctx.fillStyle = C.bg; ctx.fillText(t, W / 2, y + 3); y += 110;
    }
    ctx.fillStyle = C.muted; font(ctx, 50, 400); ctx.fillText(`in ${roundsText(d.rounds)} · Solo`, W / 2, y + 20);
    ctx.fillStyle = C.muted; font(ctx, 38, 400); ctx.fillText("Schaffst du das besser?", W / 2, 1270);
  }

  function multi(ctx, d) {
    const rows = d.rows, win = rows.filter(r => r.place === 1), unit = d.leben ? "Leben" : "Punkte";
    label(ctx, "Fußball-Quiz", W / 2, 110);
    ctx.fillStyle = C.accent; ctx.beginPath(); ctx.arc(W / 2, 270, 100, 0, Math.PI * 2); ctx.fill();
    trophy(ctx, W / 2, 270, 120, C.bg);
    ctx.fillStyle = C.accent; ctx.textAlign = "center";
    const draw = !win.length || (d.leben && win[0].score <= 0);
    const title = draw ? "Unentschieden" : win.map(r => r.name).join(" & ");
    fit(ctx, title, W / 2, 480, 96, 940, 500);
    ctx.fillStyle = C.text; font(ctx, 48, 400);
    ctx.fillText(draw ? roundsText(d.rounds) : `${win[0].score} ${unit} · ${roundsText(d.rounds)}`, W / 2, 555);

    // Treppchen: Platz 2 links, 1 Mitte, 3 rechts
    const top = rows.slice(0, 3), order = top.length === 3 ? [1, 0, 2] : top.length === 2 ? [1, 0] : [0];
    const colW = 300, gap = 20, base = 1110, heights = [300, 210, 140];
    const x0 = (W - (order.length * colW + (order.length - 1) * gap)) / 2;
    order.forEach((idx, i) => {
      const r = top[idx], h = heights[idx], x = x0 + i * (colW + gap), first = r.place === 1;
      ctx.fillStyle = first ? C.accent : idx === 1 ? C.line : C.card;
      round(ctx, x, base - h, colW, h, 18); ctx.fill();
      if (idx === 2) { ctx.strokeStyle = C.line; ctx.lineWidth = 3; ctx.stroke(); }
      ctx.fillStyle = first ? C.bg : C.text; ctx.textAlign = "center";
      font(ctx, idx === 2 ? 70 : 90, 500); ctx.fillText(String(r.place), x + colW / 2, base - h + (idx === 2 ? 80 : 110));
      if (idx < 2) { font(ctx, 40, 400); ctx.fillText(`${r.score} ${d.leben ? "Leben" : "Punkte"}`, x + colW / 2, base - h + 170); }
      else { font(ctx, 34, 400); ctx.fillText(`${r.score} ${d.leben ? "Leben" : "Punkte"}`, x + colW / 2, base - 22); }
      ctx.fillStyle = first ? C.accent : C.text;
      fit(ctx, r.name, x + colW / 2, base - h - 28, 50, colW, 500);
    });
    const rest = rows.slice(3, 6).map(r => `${r.place}. ${r.name} ${r.score}`).join("   ·   ");
    if (rest) { ctx.fillStyle = C.muted; ctx.textAlign = "center"; fit(ctx, rest, W / 2, 1185, 36, 960, 400); }
    ctx.fillStyle = C.muted; font(ctx, 36, 400); ctx.textAlign = "center"; ctx.fillText("Wer schlägt das?", W / 2, 1275);
  }

  /** Zeichnet die Karte und liefert ein PNG als Blob (oder null, wenn der Browser das nicht kann). */
  function render(d) {
    return new Promise(resolve => {
      try {
        const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
        const ctx = cv.getContext("2d");
        ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = C.line; ctx.lineWidth = 6; round(ctx, 24, 24, W - 48, H - 48, 40); ctx.stroke();
        ctx.textBaseline = "alphabetic";
        (d.kind === "solo" ? solo : multi)(ctx, d);
        cv.toBlob(b => resolve(b), "image/png");
      } catch (e) { resolve(null); }
    });
  }
  window.Card = { render };
})();
