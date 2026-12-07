/* © 2026 Jérémy Lejoly — LCML. Reproduction interdite sans autorisation.
   MOTEUR COMMUN des enquêtes « 100 % lecture » en chapitres (Le Mystère de la bibliothèque, La Gazette de Montrival…).
   Une série = une page HTML qui charge ce fichier, puis appelle :
     LCMLEnqueteSerie.lancer({ gameId, cle, emoji, titre, sousTitre, regle, S, CLUES, OBJECTS, CHAPITRES })
   - gameId : identifiant du site (plan de travail, synchronisation), ex. 'jeu_enquete_gazette'
   - cle    : début de la clé de sauvegarde sur l'appareil, ex. 'lcml_enquete_gazette'
   - S, CLUES, OBJECTS, CHAPITRES : l'histoire (voir une série existante).
   Les fonctions listePreuves(g) et nbPreuves(g) sont disponibles pour les pages « Tes preuves ».
   Toute amélioration faite ici profite à toutes les séries. */
(function () {
  'use strict';
  function lancer(cfg) {
  const S = cfg.S, CLUES = cfg.CLUES, OBJECTS = cfg.OBJECTS || {}, CHAPITRES = cfg.CHAPITRES;
  CHAPITRES.sort((a, b) => a.n - b.n);
  // Écran de l'enquête (titre, histoire, carnet, agrandissement)
  document.body.insertAdjacentHTML('afterbegin', `<div class="wrap">

  <section id="screen-title" class="card hero">
    <div class="owl">${cfg.emoji}</div>
    <h1>${cfg.titre}</h1>
    <p class="muted fred">${cfg.sousTitre || "Une enquête en 4 chapitres dont tu es le héros ou l'héroïne"}</p>
    <div class="rules">
      <ul>
        <li>🔎 ${cfg.regle || "Ici, ton meilleur outil, c'est <b>la lecture</b> : les indices se cachent dans les textes, les témoignages et les documents."}</li>
        <li>🔐 Pour avancer, il faut <b>réussir chaque énigme</b>. Si tu te trompes, relis : un indice t'aidera.</li>
        <li>📒 Les indices sont notés dans ton <b>carnet</b>. Garde-les en mémoire : ils pourront servir plus tard !</li>
        <li>🔓 Un chapitre se débloque quand tu as <b>résolu le chapitre précédent</b>.</li>
        <li>💾 Ta partie est <b>sauvegardée</b> : tu peux la reprendre plus tard, même sur une autre tablette.</li>
      </ul>
    </div>
    <div class="chapitres" id="chapitres"></div>
  </section>

  <section id="screen-story" class="hidden">
    <div class="topbar">
      <div class="title" id="story-title">${cfg.emoji} ${cfg.titre}</div>
      <button class="btn amber" id="btn-carnet">📒 Carnet <span class="count" id="clue-count">0</span></button>
      <button class="btn" id="btn-menu">⟲ Chapitres</button>
    </div>
    <article class="card story" id="story"></article>
  </section>
</div>

<div class="overlay" id="carnet">
  <div class="card">
    <h2 style="margin:0 0 4px">🎒 Mon sac</h2>
    <ul class="carnet-list" id="sac-list"></ul>
    <h2 style="margin:0 0 4px">📒 Mes indices</h2>
    <ul class="carnet-list" id="carnet-list"></ul>
    <div id="carnet-avant"></div>
    <button class="btn primary" id="btn-carnet-close" style="width:100%">Fermer le carnet</button>
  </div>
</div>

<div class="overlay" id="zoom">
  <div class="zoom-box" id="zoom-box"></div>
  <button class="btn primary" id="btn-zoom-close">✕ Fermer</button>
</div>`);

  /* =====================================================================
     MOTEUR — repris des enquêtes LCML (enquete_empereur.html), adapté :
     - 4 chapitres ; un chapitre se débloque quand le précédent est résolu ;
     - partie en cours ET chapitres résolus gardés par élève, sur l'appareil
       ET en ligne (lcml_jeux_sync.js) : on reprend sur n'importe quelle tablette ;
     - pas de temps de blocage après une erreur (décision de Jérémy, 23/11/2026) ;
     - nouvelles énigmes : « phrase » (toucher la bonne phrase) et « mot » (écrire un mot).
     Côté enseignant : seulement le signal « enquête finie » (fin gagnante du chapitre 4).
     ===================================================================== */
  const GAME_ID = cfg.gameId;
  const chap = n => CHAPITRES.find(c => c.n === n);
  const chapOf = id => { const m = /^c(\d+)_/.exec(id); return m ? parseInt(m[1], 10) : 0; };

  /* Numéros des paragraphes, mélangés comme dans un vrai livre-jeu, chapitre par chapitre (toujours les mêmes). */
  CHAPITRES.forEach(c => {
    const ids = Object.keys(S).filter(k => chapOf(k) === c.n && k !== c.first);
    let seed = 1898 + c.n;
    const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
    const nums = ids.map((_, i) => i + 2);
    for (let i = nums.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [nums[i], nums[j]] = [nums[j], nums[i]]; }
    if (S[c.first]) S[c.first].n = 1;
    ids.forEach((k, i) => { S[k].n = nums[i]; });
  });

  /* ----- Sauvegarde ----- */
  function who() {
    try {
      const st = window.parent && window.parent !== window && window.parent.state;
      if (st && st.student) return '_' + (st.studentCls || '') + '_' + st.student;
    } catch (e) {}
    return '';
  }
  const KEY = () => cfg.cle + who();
  function readJSON(k, def) { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? def : v; } catch (e) { return def; } }
  function writeJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  const asList = x => Array.isArray(x) ? x : (x && typeof x === 'object' ? Object.values(x) : []);

  /* Progression : { finis:[1,2], fins:[ids], carnets:{1:[...]} , courant:{ch,at,clues,objects,history,solved,t} | null } */
  function clean(p) {
    p = p || {};
    const out = { finis: asList(p.finis).map(Number).filter(n => chap(n)), fins: asList(p.fins).filter(id => S[id]), carnets: {}, courant: null };
    Object.keys(p.carnets || {}).forEach(k => { out.carnets[k] = asList(p.carnets[k]).filter(c => CLUES[c]); });
    const c = p.courant;
    // « Aucune partie en cours » est gardé avec sa date ({vide:true,t}) : sinon, à la fusion,
    // une ancienne partie déjà terminée reviendrait.
    if (c && c.vide) out.courant = { vide: true, t: Number(c.t) || 0 };
    else if (c && S[c.at] && !S[c.at].ending) {
      out.courant = { ch: chapOf(c.at), at: c.at, clues: asList(c.clues).filter(x => CLUES[x]), objects: asList(c.objects).filter(x => OBJECTS[x]),
        history: asList(c.history).filter(x => S[x]), solved: Object.assign({}, c.solved || {}), t: Number(c.t) || 0,
        vus: asList(c.vus).filter(x => S[x]) };
    }
    return out;
  }
  // Fusion de deux sauvegardes (tablette / en ligne) : on garde tout ce qui a été résolu,
  // et la partie en cours la plus récente (sauf si son chapitre est déjà résolu).
  function merge(a, b) {
    a = clean(a); b = clean(b);
    const out = { finis: [], fins: [], carnets: {}, courant: null };
    out.finis = Array.from(new Set(a.finis.concat(b.finis))).sort();
    out.fins = Array.from(new Set(a.fins.concat(b.fins)));
    Object.keys(a.carnets).concat(Object.keys(b.carnets)).forEach(k => {
      out.carnets[k] = Array.from(new Set((a.carnets[k] || []).concat(b.carnets[k] || [])));
    });
    const ca = a.courant, cb = b.courant;
    let c = ca && cb ? (cb.t > ca.t ? cb : ca) : (ca || cb);
    out.courant = c || null;
    return out;
  }
  const sync = window.LCMLSync ? LCMLSync.create({ game: GAME_ID, key: KEY, merge: merge,
    onChange: () => { prog = clean(readJSON(KEY(), null)); if (!$('screen-title').classList.contains('hidden')) renderTitle(); } }) : null;

  let prog = clean(readJSON(KEY(), null));
  function save() {
    // On fusionne avec ce qui est déjà enregistré (une synchronisation a pu arriver entre-temps).
    prog = merge(readJSON(KEY(), null), prog);
    writeJSON(KEY(), prog);
    if (sync) sync.push();
  }
  const unlocked = n => n === 1 || prog.finis.indexOf(n - 1) !== -1;
  const enCours = () => (prog.courant && !prog.courant.vide) ? prog.courant : null;

  /* ----- État de la partie ----- */
  let game = null;     // = prog.courant pendant le jeu
  const $ = (id) => document.getElementById(id);
  const story = $('story');
  let spotSel = null, errors = 0, solvedNow = false, orderSeq = [];

  function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
  function has(x) { return game.clues.indexOf(x) !== -1 || game.objects.indexOf(x) !== -1; }
  function nbPreuves(g) { return chap(g.ch).preuves.filter(c => g.clues.indexOf(c) !== -1).length; }
  function listePreuves(g) {
    const list = chap(g.ch).preuves.filter(c => g.clues.indexOf(c) !== -1);
    if (!list.length) return "<p><b>Tu n'as aucune preuve…</b></p>";
    return "<p>Tu présentes <b>" + list.length + " preuve" + (list.length > 1 ? "s" : "") + "</b> :</p><ul class='proofs'>" + list.map(c => "<li>🔎 " + CLUES[c] + "</li>").join('') + "</ul>";
  }

  /* ----- Écran des chapitres ----- */
  function renderTitle() {
    prog = clean(readJSON(KEY(), null));
    const cur = enCours();
    $('chapitres').innerHTML = CHAPITRES.map(c => {
      const fini = prog.finis.indexOf(c.n) !== -1, open = unlocked(c.n) && c.pret, enCours = cur && cur.ch === c.n;
      const fins = c.endings.filter(e => prog.fins.indexOf(e.id) !== -1).length;
      let etat, btn = '';
      if (!c.pret) etat = "🕐 Bientôt disponible";
      else if (!unlocked(c.n)) etat = "🔒 Résous d'abord le chapitre " + (c.n - 1) + " pour le débloquer.";
      else if (fini) etat = "✅ Résolu";
      else etat = c.resume;
      if (open) {
        if (enCours) btn = `<button class="btn primary" data-act="resume" data-ch="${c.n}">▶ Reprendre</button>`;
        else if (cur && !enCours) btn = '';
        else btn = `<button class="btn ${fini ? '' : 'primary'}" data-act="start" data-ch="${c.n}">${fini ? '🔄 Rejouer' : '▶ Commencer'}</button>`;
      }
      const autre = open && cur && !enCours ? `<div class="muted">Termine d'abord le chapitre ${cur.ch}, en cours.</div>` : '';
      return `<div class="chap ${fini ? 'fini' : ''} ${open ? '' : 'verrou'}"><span class="num">${fini ? '✓' : c.n}</span>
        <div class="info"><b>Chapitre ${c.n} — ${c.titre}</b> <span class="muted">(niveau ${c.niveau})</span><div class="muted">${etat}</div>${autre}</div>${btn}</div>`;
    }).join('') + (cur ? `<div class="muted" style="text-align:center">Tu peux aussi <button class="btn" data-act="abandon" style="min-height:36px;padding:4px 10px">recommencer le chapitre ${cur.ch} depuis le début</button></div>` : '');
    $('screen-title').classList.remove('hidden');
    $('screen-story').classList.add('hidden');
  }
  function showStory() {
    $('screen-title').classList.add('hidden'); $('screen-story').classList.remove('hidden');
    $('story-title').textContent = cfg.emoji + ' Chapitre ' + game.ch + ' — ' + chap(game.ch).titre;
  }
  function startChapter(n) {
    game = { ch: n, at: chap(n).first, clues: [], objects: [], history: [], solved: {}, t: Date.now(), vus: [] };
    prog.courant = game;
    showStory(); goTo(game.at, { noHistory: true });
  }

  function goTo(id, opts) {
    opts = opts || {};
    if (!opts.noHistory && game.at !== id) game.history.push(game.at);
    game.at = id;
    if (!game.vus) game.vus = [];
    if (game.vus.indexOf(id) === -1) game.vus.push(id);
    errors = 0; solvedNow = false; orderSeq = []; spotSel = null;
    const p = S[id];
    const freshClues = [], freshObjs = [];
    if (!opts.resume) {
      (p.clues || []).forEach(c => { if (game.clues.indexOf(c) === -1) { game.clues.push(c); freshClues.push(c); } });
      (p.objects || []).forEach(o => { if (game.objects.indexOf(o) === -1) { game.objects.push(o); freshObjs.push(o); } });
    }
    game.t = Date.now();
    let newEnding = false;
    if (p.ending) {
      newEnding = prog.fins.indexOf(id) === -1;
      if (newEnding) prog.fins.push(id);
      if (p.ending.type === 'win') {
        if (prog.finis.indexOf(game.ch) === -1) prog.finis.push(game.ch);
        prog.carnets[game.ch] = game.clues.slice();
        prog.courant = { vide: true, t: Date.now() };
      } else {
        // Fin ratée : la partie continue (retour à l'enquête), on garde le paragraphe d'où l'on repartira.
        prog.courant = Object.assign({}, game, { at: p.ending.backTo || chap(game.ch).first });
      }
    } else prog.courant = game;
    save();
    renderPara(p, freshClues, freshObjs, newEnding);
    updateCount();
    window.scrollTo(0, 0);
  }

  function renderPara(p, freshClues, freshObjs, newEnding) {
    // Retour à la page précédente (lu trop vite, mauvais bouton, reprise le lendemain) : on remonte le chemin
    // déjà parcouru. Les énigmes déjà réussies restent réussies ; aucune n'est sautée.
    const prev = !p.ending && pagePrecedente(false);
    let html = prev ? `<div class="prev-row"><button class="btn prev-btn" data-act="prev">← Page précédente</button></div>` : '';
    // Pas de numéro de paragraphe ni de « Va au … » (décision de Jérémy, 23/11/2026) : sur écran, cela n'a pas de sens.
    html += `<div class="para-head"><h2>${p.title}</h2></div>`;
    if (p.before) html += p.before(game);
    html += p.text.map(t => /^<div/.test(t) ? t : `<p>${t}</p>`).join('');
    if (p.dynamic) html += p.dynamic(game);
    freshObjs.forEach(o => { html += `<div class="obj-found">🎒 <b>Objet ajouté à ton sac :</b> ${OBJECTS[o]}</div>`; });
    freshClues.forEach(c => { html += `<div class="clue-found">📒 <b>Nouvel indice noté dans ton carnet :</b> ${CLUES[c]}</div>`; });

    if (p.enigme) {
      if (game.solved[game.at]) {
        const e = p.enigme;
        // Revoir l'image déjà résolue (avec l'endroit trouvé) et ce qu'on y avait découvert
        if (e.kind === 'spot' && e.img) {
          const z = e.zone, pc = v => (v * 100).toFixed(1) + '%';
          html += `<div class="spot done revu zoomable"><img src="${e.img}" alt="${esc(e.alt || '')}" draggable="false"><span class="spot-zone" style="left:${pc(z.x1)};top:${pc(z.y1)};width:${pc(z.x2 - z.x1)};height:${pc(z.y2 - z.y1)}"></span></div>`;
          html += `<p class="muted spot-help">Touche l'image pour l'agrandir.</p>`;
        }
        html += `<div class="feedback ok" style="margin-bottom:12px">✅ Tu as déjà résolu cette énigme.${e.success ? '<br>' + e.success : ''}</div>`;
        html += `<div class="choices">${choiceBtn({ label: "Continuer", to: p.enigme.to })}</div>`;
      } else {
        html += renderEnigme(p.enigme);
        html += `<div class="choices" id="after-enigme"></div>`;
      }
    } else if (p.auto) {
      html += `<div class="choices">${choiceBtn({ label: p.autoLabel || "Continuer", to: p.auto(game) })}</div>`;
    } else if (p.ending) {
      const c = chap(game.ch), win = p.ending.type === 'win';
      const icon = win ? '🏆' : p.ending.type === 'half' ? '🤔' : '❌';
      const label = win ? 'Chapitre résolu !' : p.ending.type === 'half' ? 'Fin à moitié réussie' : 'Fin ratée';
      const found = c.endings.filter(e => prog.fins.indexOf(e.id) !== -1).length;
      html += `<div class="ending-box ${p.ending.type}"><div class="big">${icon}</div><h3>${label}</h3><p style="margin:6px 0 4px">${p.ending.title}</p></div>`;
      const next = chap(game.ch + 1);
      if (win && next) html += `<div class="next-chap">🔓 <b>Chapitre ${next.n} débloqué : ${next.titre}</b>${next.pret ? '' : '<br><span class="muted">Il arrive bientôt !</span>'}</div>`;
      html += `<div class="ending-actions">`;
      if (!win) html += `<button class="btn primary" data-act="backTo" data-target="${p.ending.backTo || c.first}">↩ Retourner enquêter</button>`;
      if (win && next && next.pret) html += `<button class="btn primary" data-act="start" data-ch="${next.n}">▶ Chapitre ${next.n}</button>`;
      html += `<button class="btn" data-act="menu">${cfg.emoji} Les chapitres</button></div>`;
      // Enseignant : seulement « enquête finie », à la fin gagnante du dernier chapitre. Aucun score.
      if (win && !next) { try { if (window.parent && window.parent !== window && typeof window.parent.ptEnqueteFinie === 'function') window.parent.ptEnqueteFinie(GAME_ID); } catch (e) {} }
      if (win && typeof confetti === 'function') setTimeout(() => { try { confetti({ particleCount: 150, spread: 80, origin: { y: .6 } }); } catch (e) {} }, 250);
    } else {
      const list = p.choices.filter(c => (!c.requires || has(c.requires)) && (!c.requiresNot || !has(c.requiresNot)));
      html += `<div class="choices">${p.prompt ? `<div class="prompt">${p.prompt}</div>` : ''}${list.map(choiceBtn).join('')}</div>`;
    }
    story.innerHTML = html;
  }

  // Dernière page « lisible » du chemin (on saute les pages de calcul automatique, comme « Tes preuves »).
  function pagePrecedente(retirer) {
    const h = game.history;
    let i = h.length - 1;
    while (i >= 0 && (!S[h[i]] || S[h[i]].auto || S[h[i]].ending)) i--;
    if (i < 0) return null;
    const id = h[i];
    if (retirer) game.history = h.slice(0, i);
    return id;
  }

  // Page déjà lue (demande de Jérémy) : le bouton est coloré, pour ne pas relire 3 fois la même page.
  // On ne marque pas les pages « carrefour » (le hall, la réunion finale), où l'on revient sans cesse.
  const estCarrefour = id => S[id] && S[id].choices && S[id].choices.length >= 3;
  function choiceBtn(c) {
    const vu = !c.accuse && game && game.vus && game.vus.indexOf(c.to) !== -1 && !estCarrefour(c.to);
    const cls = (c.accuse ? 'accuse' : (c.cls || '')) + (vu ? ' vu' : '');
    return `<button class="choice ${cls}" data-to="${c.to}">${c.accuse ? '⚖️ ' : ''}${esc(c.label)}${vu ? '<span class="vu-tag">✓ déjà lu</span>' : ''}<span class="go">➜</span></button>`;
  }

  const inputAttrs = 'type="text" inputmode="numeric" pattern="[0-9]*" maxlength="5" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"';
  function renderEnigme(e) {
    let h = `<div class="enigme" id="enigme"><h3>${e.title}</h3><p class="q">${e.question}</p>`;
    if (e.kind === 'number') {
      h += `<div class="answer-row"><input id="ans-0" ${inputAttrs} aria-label="Réponse">${e.unit ? `<span class="unit">${e.unit}</span>` : ''}</div>`;
    } else if (e.kind === 'numbers') {
      e.fields.forEach((f, i) => { h += `<div class="answer-row"><label for="ans-${i}">${f.label}</label><input id="ans-${i}" ${inputAttrs}></div>`; });
    } else if (e.kind === 'heure') {
      const a2 = 'type="text" inputmode="numeric" pattern="[0-9]*" maxlength="2" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"';
      h += `<div class="answer-row heure-row">${e.avant ? `<span class="heure-txt">${e.avant}</span>` : ''}<input id="ans-0" class="heure-input" ${a2} aria-label="Heures"><span class="heure-h">h</span><input id="ans-1" class="heure-input" ${a2} aria-label="Minutes">${e.duree ? '<span class="heure-h">min</span>' : ''}${e.apres ? `<span class="heure-txt">${e.apres}</span>` : ''}</div>`;
    } else if (e.kind === 'mot') {
      h += `<div class="answer-row"><input id="ans-0" class="mot-input" type="text" maxlength="30" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" aria-label="Réponse"></div>`;
    } else if (e.kind === 'qcm') {
      if (e.multi) h += `<p class="muted" style="margin:-4px 0 8px">Plusieurs réponses possibles : touche <b>toutes</b> les bonnes.</p>`;
      h += `<div class="qcm${e.multi ? ' multi' : ''}">` + e.options.map((o, i) => `<button type="button" data-opt="${i}">${o}</button>`).join('') + `</div>`;
    } else if (e.kind === 'phrase') {
      h += `<div class="passage${e.dialogue ? ' dialogue' : ''}">` + e.passage.map((t, i) => `<span class="ph" role="button" tabindex="0" data-ph="${i}">${t}</span>`).join(e.dialogue ? '' : ' ') + `</div>`;
      if ((e.need || 1) > 1) h += `<p class="muted" style="margin:-4px 0 8px">Touche <b>${e.need}</b> phrases.</p>`;
    } else if (e.kind === 'grid') {
      h += `<div class="grid-wrap"><table class="grid"><thead><tr><th></th>` + e.cols.map(c => `<th>${c}</th>`).join('') + `</tr></thead><tbody>` +
        e.rows.map((r, i) => `<tr><td class="rl">${r.label}</td>` + e.cols.map((c, k) => `<td><button type="button" data-gr="${i},${k}" aria-label="${r.label} : ${c}" aria-pressed="false"></button></td>`).join('') + `</tr>`).join('') +
        `</tbody></table></div>`;
    } else if (e.kind === 'order') {
      h += `<div class="order">` + e.items.map((it, i) => `<button type="button" data-ord="${i}"><span class="rank"></span><span>${it}</span></button>`).join('') + `</div>`;
      h += `<div class="order-tools"><button class="btn" type="button" data-act="ordreset">↺ Tout effacer</button></div>`;
    } else if (e.kind === 'classify') {
      h += `<div class="classify">` + e.items.map((it, i) => `<div class="cl-row" data-row="${i}"><span class="cl-label">${it.label}</span><span class="cl-btns">` +
        e.categories.map((c, k) => `<button type="button" data-cl="${k}">${c}</button>`).join('') + `</span></div>`).join('') + `</div>`;
    } else if (e.kind === 'spot') {
      h += `<div class="spot"><img src="${e.img}" alt="${esc(e.alt || '')}" draggable="false"><span class="spot-mark"></span></div><p class="muted spot-help">Touche l'image : un cercle apparait. Tu peux le déplacer en touchant ailleurs.</p>`;
    }
    h += `<button class="btn primary" data-act="check">Valider</button><div id="enigme-fb"></div></div>`;
    return h;
  }

  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');

  function checkEnigme() {
    if (solvedNow) return;
    const e = S[game.at].enigme, fb = $('enigme-fb');
    let ok = false, said = '', special = '';
    if (e.kind === 'number' || e.kind === 'numbers') {
      const answers = e.kind === 'number' ? [e.answer] : e.fields.map(f => f.answer);
      const vals = answers.map((_, i) => ($('ans-' + i).value || '').replace(/\D/g, ''));
      if (vals.some(v => !v)) { fb.innerHTML = `<div class="feedback info">${answers.length > 1 ? 'Complète <b>toutes</b> les cases' : 'Écris un nombre'} avant de valider.</div>`; return; }
      ok = vals.every((v, i) => parseInt(v, 10) === answers[i]);
      said = ` Tu as écrit ${vals.join(' et ')}.`;
    } else if (e.kind === 'heure') {
      const hh = ($('ans-0').value || '').replace(/\D/g, ''), mm = ($('ans-1').value || '').replace(/\D/g, '');
      if (!hh || !mm) { fb.innerHTML = `<div class="feedback info">Écris les heures <b>et</b> les minutes avant de valider.</div>`; return; }
      ok = parseInt(hh, 10) === e.answer.h && parseInt(mm, 10) === e.answer.m;
      said = e.duree ? ` Tu as écrit ${parseInt(hh, 10)} h ${parseInt(mm, 10)} min.` : ` Tu as écrit ${parseInt(hh, 10)} h ${String(parseInt(mm, 10)).padStart(2, '0')}.`;
    } else if (e.kind === 'mot') {
      const v = norm($('ans-0').value);
      if (!v) { fb.innerHTML = `<div class="feedback info">Écris ta réponse avant de valider.</div>`; return; }
      ok = e.answers.some(a => norm(a) === v);
    } else if (e.kind === 'qcm' && e.multi) {
      const sel = Array.from(story.querySelectorAll('.qcm button.sel')).map(b => parseInt(b.getAttribute('data-opt'), 10));
      if (!sel.length) { fb.innerHTML = `<div class="feedback info">Touche au moins une réponse avant de valider.</div>`; return; }
      const manque = e.answer.filter(i => sel.indexOf(i) === -1).length, trop = sel.filter(i => e.answer.indexOf(i) === -1).length;
      ok = !manque && !trop;
      // Message général (valable pour toutes les questions) + nombre de réponses cochées, pour repérer une case oubliée hors de l'écran.
      said = ' Tu as coché ' + sel.length + ' réponse' + (sel.length > 1 ? 's' : '') + '. ' +
        (trop ? 'Au moins une de tes réponses n\'est pas bonne.' : 'Il manque au moins une bonne réponse.');
    } else if (e.kind === 'qcm') {
      const sel = story.querySelector('.qcm button.sel');
      if (!sel) { fb.innerHTML = `<div class="feedback info">Choisis une réponse avant de valider.</div>`; return; }
      ok = parseInt(sel.getAttribute('data-opt'), 10) === e.answer;
    } else if (e.kind === 'phrase') {
      const need = e.need || 1;
      const sel = Array.from(story.querySelectorAll('.passage .ph.sel')).map(s => parseInt(s.dataset.ph, 10));
      if (sel.length !== need) { fb.innerHTML = `<div class="feedback info">${need === 1 ? 'Touche <b>une</b> phrase du texte' : 'Touche <b>' + need + '</b> phrases du texte'} avant de valider.</div>`; return; }
      ok = sel.every(i => e.answer.indexOf(i) !== -1);
      const piege = sel.find(i => e.answer.indexOf(i) === -1 && e.pieges && e.pieges[i]);
      if (!ok && piege !== undefined) special = e.pieges[piege];
    } else if (e.kind === 'grid') {
      let wrong = 0;
      e.rows.forEach((r, i) => r.answer.forEach((v, k) => { const b = story.querySelector(`[data-gr="${i},${k}"]`); if ((b.classList.contains('on') ? 1 : 0) !== v) wrong++; }));
      ok = wrong === 0;
      said = wrong ? (wrong === 1 ? ' Une case n\'est pas juste.' : ' ' + wrong + ' cases ne sont pas justes.') : '';
    } else if (e.kind === 'order') {
      if (orderSeq.length < e.items.length) { fb.innerHTML = `<div class="feedback info">${e.incomplete || 'Touche <b>tous</b> les éléments dans l\'ordre avant de valider.'}</div>`; return; }
      ok = orderSeq.every((v, i) => v === e.answer[i]);
    } else if (e.kind === 'classify') {
      const rows = Array.from(story.querySelectorAll('.cl-row'));
      const picks = rows.map(r => { const b = r.querySelector('button.sel'); return b ? parseInt(b.getAttribute('data-cl'), 10) : -1; });
      rows.forEach((r, i) => r.classList.toggle('missing', picks[i] === -1));
      const left = picks.filter(v => v === -1).length;
      if (left) { fb.innerHTML = `<div class="feedback info">Il reste ${left === 1 ? '<b>1 ligne</b>' : '<b>' + left + ' lignes</b>'} sans réponse : touche un bouton sur chaque ligne avant de valider.</div>`; return; }
      const wrong = picks.filter((v, i) => v !== e.items[i].answer).length;
      ok = wrong === 0;
      said = wrong ? (wrong === 1 ? ' Une ligne est mal classée.' : ' ' + wrong + ' lignes sont mal classées.') : '';
    } else if (e.kind === 'spot') {
      if (!spotSel) { fb.innerHTML = `<div class="feedback info">Touche d'abord l'endroit de l'image où tu vois un indice, puis valide.</div>`; return; }
      const z = e.zone;
      ok = spotSel.x >= z.x1 && spotSel.x <= z.x2 && spotSel.y >= z.y1 && spotSel.y <= z.y2;
    }

    if (ok) {
      solvedNow = true;
      game.solved[game.at] = true;
      prog.courant = game; save();
      story.querySelectorAll('#enigme input').forEach(i => { i.readOnly = true; });
      const q = story.querySelector('.qcm'); if (q) { q.classList.add('done'); q.querySelectorAll('.sel').forEach(b => b.classList.add('good')); }
      const ps = story.querySelector('.passage'); if (ps) ps.classList.add('done');
      const cl = story.querySelector('.classify'); if (cl) cl.classList.add('done');
      const spd = story.querySelector('.spot'); if (spd) spd.classList.add('done');
      const gw = story.querySelector('.grid-wrap'); if (gw) gw.classList.add('grid-done');
      const od = story.querySelector('.order'); if (od) { od.classList.add('done'); const rt = story.querySelector('[data-act="ordreset"]'); if (rt) rt.remove(); }
      story.querySelector('[data-act="check"]').remove();
      fb.innerHTML = `<div class="feedback ok">✅ ${e.success}</div>`;
      $('after-enigme').innerHTML = choiceBtn({ label: "Continuer l'enquête", to: e.to });
      return;
    }
    errors++;
    const aide = errors >= 2 ? `💡 <b>Indice :</b> ${e.hint}` : `📖 Relis bien le texte et la question : la réponse s'y trouve. Prends ton temps !`;
    fb.innerHTML = `<div class="feedback ko">❌ Ce n'est pas ça.${esc(said)}${special ? '<br>🤔 ' + special : ''}<br>${aide}</div>`;
  }

  function paintOrder() {
    story.querySelectorAll('.order button').forEach(b => {
      const pos = orderSeq.indexOf(parseInt(b.dataset.ord, 10));
      b.classList.toggle('sel', pos !== -1);
      b.querySelector('.rank').textContent = pos === -1 ? '' : pos + 1;
    });
    const fb = $('enigme-fb'); if (fb && fb.querySelector('.feedback.info')) fb.innerHTML = '';
  }

  function updateCount() { $('clue-count').textContent = game ? game.clues.length + game.objects.length : 0; }
  function openCarnet() {
    $('sac-list').innerHTML = game.objects.length ? game.objects.map(o => `<li>${OBJECTS[o]}</li>`).join('') : `<li class="muted">Ton sac est vide.</li>`;
    $('carnet-list').innerHTML = game.clues.length ? game.clues.map(c => `<li>🔎 ${CLUES[c]}</li>`).join('') : `<li class="muted">Aucun indice pour l'instant. Mène l'enquête !</li>`;
    // Souvenirs des chapitres déjà résolus : ils pourront servir plus tard.
    const avant = CHAPITRES.filter(c => c.n < game.ch && (prog.carnets[c.n] || []).length);
    $('carnet-avant').innerHTML = avant.map(c => `<div class="carnet-chap">📖 Souvenirs du chapitre ${c.n} — ${c.titre}</div><ul class="carnet-list">` +
      prog.carnets[c.n].map(k => `<li>🔎 ${CLUES[k]}</li>`).join('') + `</ul>`).join('');
    $('carnet').classList.add('open');
  }

  story.addEventListener('click', (ev) => {
    const sp = ev.target.closest && ev.target.closest('.spot:not(.revu)');
    if (sp) {
      if (solvedNow) return;
      const r = sp.querySelector('img').getBoundingClientRect();
      if (!r.width || !r.height) return;
      spotSel = { x: Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height)) };
      const mk = sp.querySelector('.spot-mark');
      mk.style.left = (spotSel.x * 100) + '%'; mk.style.top = (spotSel.y * 100) + '%'; mk.classList.add('on');
      const fb = $('enigme-fb'); if (fb && fb.querySelector('.feedback.info')) fb.innerHTML = '';
      return;
    }
    const ph = ev.target.closest && ev.target.closest('.passage .ph');
    if (ph) {
      if (solvedNow) return;
      const e = S[game.at].enigme, need = e.need || 1;
      if (need === 1) story.querySelectorAll('.passage .ph').forEach(s => s.classList.toggle('sel', s === ph));
      else ph.classList.toggle('sel');
      const fb = $('enigme-fb'); if (fb && fb.querySelector('.feedback.info')) fb.innerHTML = '';
      return;
    }
    const zm = ev.target.closest && ev.target.closest('.zoomable');
    if (zm) { $('zoom-box').innerHTML = zm.outerHTML; $('zoom').classList.add('open'); return; }
    const t = ev.target.closest('button');
    if (!t) return;
    if (t.dataset.to) { goTo(t.dataset.to); return; }
    if (t.dataset.gr !== undefined) {
      if (solvedNow) return;
      const on = !t.classList.contains('on');
      t.classList.toggle('on', on); t.textContent = on ? '✓' : ''; t.setAttribute('aria-pressed', on ? 'true' : 'false');
      return;
    }
    if (t.dataset.ord !== undefined) {
      if (solvedNow) return;
      const k = parseInt(t.dataset.ord, 10), pos = orderSeq.indexOf(k);
      if (pos === -1) orderSeq.push(k); else orderSeq = orderSeq.slice(0, pos);
      paintOrder();
      return;
    }
    if (t.dataset.cl !== undefined) {
      if (solvedNow) return;
      const row = t.closest('.cl-row');
      row.querySelectorAll('button').forEach(b => b.classList.toggle('sel', b === t));
      row.classList.remove('missing');
      return;
    }
    if (t.dataset.opt !== undefined) {
      if (solvedNow) return;
      if (t.parentNode.classList.contains('multi')) t.classList.toggle('sel');
      else t.parentNode.querySelectorAll('button').forEach(b => b.classList.toggle('sel', b === t));
      return;
    }
    const act = t.dataset.act;
    if (act === 'check') checkEnigme();
    else if (act === 'ordreset') { if (!solvedNow) { orderSeq = []; paintOrder(); } }
    else if (act === 'menu') renderTitle();
    else if (act === 'backTo') goTo(t.dataset.target, { noHistory: true });
    else if (act === 'prev') { const id = pagePrecedente(true); if (id) goTo(id, { noHistory: true }); }
    else if (act === 'start') startChapter(parseInt(t.dataset.ch, 10));
  });
  story.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && ev.target.tagName === 'INPUT') { ev.preventDefault(); checkEnigme(); }
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.classList && ev.target.classList.contains('ph')) { ev.preventDefault(); ev.target.click(); }
  });

  $('chapitres').parentNode.addEventListener('click', (ev) => {
    const t = ev.target.closest('button'); if (!t || !t.dataset.act) return;
    if (t.dataset.act === 'start') startChapter(parseInt(t.dataset.ch, 10));
    else if (t.dataset.act === 'resume') {
      game = enCours(); if (!game) { renderTitle(); return; }
      showStory(); goTo(game.at, { noHistory: true, resume: true });
    } else if (t.dataset.act === 'abandon') {
      const c = enCours(); if (c) startChapter(c.ch);
    }
  });
  $('btn-menu').addEventListener('click', renderTitle);
  $('btn-carnet').addEventListener('click', openCarnet);
  $('btn-carnet-close').addEventListener('click', () => $('carnet').classList.remove('open'));
  $('zoom').addEventListener('click', () => { $('zoom').classList.remove('open'); $('zoom-box').innerHTML = ''; });
  $('carnet').addEventListener('click', (ev) => { if (ev.target.id === 'carnet') $('carnet').classList.remove('open'); });
  window.lcmlOnLeave = () => { $('carnet').classList.remove('open'); renderTitle(); };


  window.listePreuves = listePreuves; window.nbPreuves = nbPreuves;
  window.__enquete = { S, CLUES, CHAPITRES, goTo, get game() { return game; }, get prog() { return prog; }, merge, startChapter };
  renderTitle();
  }
  window.LCMLEnqueteSerie = { lancer };
})();
