// podcatcher.fm contact form.
// Sends to data-endpoint (a GoHighLevel inbound webhook) as JSON once that URL is set on the <form>.
// Until then, Send opens the visitor's own email app with everything filled in (the address is never shown on the page).
(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const form = $("[data-form]"); if (!form) return;
  const msg = $("[data-msg]");
  const TO = ["contact", "podcatcher.fm"].join("@");

  // the link can choose the topic: /contact?topic=early | general | production | podcast | privacy
  const want = new URLSearchParams(location.search).get("topic");
  const pick = want && $(`input[name=topic][value="${want.replace(/[^a-z]/g, "")}"]`, form);
  if (pick) pick.checked = true;

  const topic = () => form.topic.value;
  const LABEL = { early: "Anything else we should know?", general: "Message", production: "Tell us about the project",
                  podcast: "Tell us about the show", privacy: "Anything else we should know?" };
  const SUBJECT = { early: "Early access", general: "Question", production: "Media production",
                    podcast: "Podcast production", privacy: "Privacy request" };
  const apply = () => {
    const t = topic();
    $$("[data-path]", form).forEach((q) => { const p = q.dataset.path.split(" "); q.classList.toggle("off", !(p.includes("all") || p.includes(t))); });
    $("[data-msg-label]").textContent = LABEL[t] || "Message";
    $("[data-send]").textContent = t === "privacy" ? "Send request" : t === "early" ? "Request access" : "Send";
    form.message.required = t === "general" || t === "production";
  };
  form.addEventListener("change", (e) => { if (e.target.name === "topic") apply(); });
  apply();

  const collect = () => {
    const out = { topic: SUBJECT[topic()], page: location.href };
    $$(".q:not(.off)", form).forEach((q) => $$("input, select, textarea", q).forEach((el) => {
      if (!el.name || el.name === "topic" || el.name === "company_site") return;
      if (el.type === "checkbox") { if (el.checked) out[el.name] = [...(out[el.name] || []), el.value]; }
      else if (el.type === "radio") { if (el.checked) out[el.name] = el.value; }
      else if (el.value.trim()) out[el.name] = el.value.trim();
    }));
    Object.keys(out).forEach((k) => Array.isArray(out[k]) && (out[k] = out[k].join(", ")));
    return out;
  };

  const NAMES = { name: "Name", email: "Email", who_early: "About them", show: "Show or company", show_link: "Link",
                  cadence: "Releases", company: "Company", need: "Needs", stage: "Show stage", where: "Recording",
                  pneed: "Needs", date: "Date", location: "Location", episodes: "Episodes a month", budget: "Budget",
                  request: "Request", who: "They are", about: "About", message: "Message" };

  form.addEventListener("submit", async (e) => {
    e.preventDefault(); msg.textContent = "";
    if (form.company_site.value) return;                          // bots fill the hidden field
    let ok = true;
    $$(".q:not(.off) [required]", form).forEach((el) => {
      const bad = el.type === "email" ? !/^\S+@\S+\.\S+$/.test(el.value) : !el.value.trim();
      el.classList.toggle("bad", bad); if (bad) ok = false;
    });
    if (topic() === "privacy" && !form.request.value) ok = false;
    if (!ok) { msg.textContent = "A couple of things still need filling in."; return; }
    const data = collect(), url = form.dataset.endpoint;
    if (url) {
      try { const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) }); if (!r.ok) throw 0; }
      catch { msg.textContent = "That didn't send. Try again in a minute."; return; }
    } else {
      // no webhook yet: hand it to the visitor's email app, already written
      const body = Object.entries(data).filter(([k]) => k !== "topic" && k !== "page")
        .map(([k, v]) => `${NAMES[k] || k}: ${v}`).join("\n");
      location.href = `mailto:${TO}?subject=${encodeURIComponent("Podcatcher: " + data.topic + " from " + (data.name || ""))}&body=${encodeURIComponent(body)}`;
    }
    $("[data-done-text]").textContent = topic() === "privacy" ? "We'll email you to confirm it's you, then reply within 30 days."
      : url ? "We'll reply within a day." : "Your email app should have opened with everything filled in. Hit send there and we'll reply within a day.";
    form.classList.add("sent"); $("[data-done]").hidden = false;
  });
})();
