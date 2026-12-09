/* © 2026 Jérémy Lejoly — LCML.
 * Reprise d'une épreuve CEB non terminée (sciences, histoire/géo).
 * Chaque clic de réponse (et chaque choix dans une liste) est noté sur la tablette, par élève.
 * À la réouverture, les mêmes clics sont rejoués : réponses, corrections, score et onglet reviennent
 * exactement comme avant. La mémoire est effacée quand le bilan final est enregistré ou quand
 * l'élève recommence. Mémoire locale à la tablette, gardée 21 jours.
 */
(function () {
  'use strict';
  var MAX_JOURS = 21;
  // Clics qui modifient l'épreuve (réponses + navigation). Les autres (bilan, recommencer…) sont ignorés.
  var A_NOTER = /^\s*(selectSingleOption|checkQCM|selectTF|selectTrueFalse|validateSection|checkCompletion|switchTab|switchTheme|nextTab|prevTab)\s*\(/;
  var RECOMMENCER = /^\s*(restartQuiz|resetAll|location\.reload)\s*\(/;

  function eleve() {
    try {
      var e = window.parent && window.parent !== window && window.parent.lcmlEleveCourant && window.parent.lcmlEleveCourant();
      if (e) return (e.cls || '') + '_' + (e.eleve || 'anonyme');
    } catch (err) {}
    return '_anonyme';
  }
  var fichier = decodeURIComponent(location.pathname.split('/').pop() || 'ceb').replace(/\.html$/, '');
  var CLE = 'lcml_ceb_encours_' + fichier + '_' + eleve();

  function lire() {
    try {
      var d = JSON.parse(localStorage.getItem(CLE));
      if (!d || !Array.isArray(d.j) || !d.j.length || Date.now() - (d.t || 0) > MAX_JOURS * 864e5) return null;
      return d;
    } catch (e) { return null; }
  }
  function ecrire(j) { try { localStorage.setItem(CLE, JSON.stringify({ t: Date.now(), j: j })); } catch (e) {} }
  function effacer() { try { localStorage.removeItem(CLE); } catch (e) {} }

  function texte(el) { return (el.textContent || '').replace(/\s+/g, ' ').trim().replace(/^[A-H][).] /, ''); }
  // Les choix sont mélangés à chaque ouverture : on reconnait un bouton à son action + son texte.
  function cible(el) {
    var oc = el.getAttribute('onclick'), tx = texte(el), n = 0;
    var tous = document.querySelectorAll('[onclick]');
    for (var i = 0; i < tous.length; i++) {
      if (tous[i] === el) break;
      if (tous[i].getAttribute('onclick') === oc && texte(tous[i]) === tx) n++;
    }
    return { oc: oc, tx: tx, n: n };
  }
  function retrouver(c) {
    var tous = document.querySelectorAll('[onclick]'), n = 0;
    for (var i = 0; i < tous.length; i++) {
      if (tous[i].getAttribute('onclick') === c.oc && texte(tous[i]) === c.tx) { if (n === c.n) return tous[i]; n++; }
    }
    return null;
  }
  function estFini() { try { return typeof saved !== 'undefined' && saved === true; } catch (e) { return false; } }

  var journal = [], rejeu = false;

  function noter(e) {
    journal.push(e);
    ecrire(journal);
  }
  // Clics (phase de capture : noté avant que l'épreuve ne réagisse)
  document.addEventListener('click', function (ev) {
    if (rejeu) return;
    var el = ev.target && ev.target.closest && ev.target.closest('[onclick]');
    if (!el) return;
    var oc = el.getAttribute('onclick') || '';
    if (RECOMMENCER.test(oc)) { effacer(); return; }
    if (!A_NOTER.test(oc) || el.disabled) return;
    noter({ c: cible(el), t: Date.now() });
    // Certaines épreuves affichent le bilan un peu après la dernière réponse (600 ms) : on revérifie.
    [0, 900, 2500].forEach(function (ms) { setTimeout(function () { if (estFini()) effacer(); }, ms); });
  }, true);
  // Listes déroulantes (associations)
  document.addEventListener('change', function (ev) {
    if (rejeu || !ev.target || ev.target.tagName !== 'SELECT') return;
    var sel = Array.prototype.indexOf.call(document.querySelectorAll('select'), ev.target);
    noter({ s: sel, v: ev.target.value, t: Date.now() });
  }, true);

  function rejouer(d) {
    rejeu = true;
    // Pendant le rejeu : pas de défilement ni de confettis, et l'horloge rejoue l'heure de chaque clic
    // (les gardes « double clic » de 600 ms réagissent donc exactement comme la première fois).
    var vraiNow = Date.now, t = 0, vraiScrollTo = window.scrollTo,
        vraiSIV = Element.prototype.scrollIntoView, vraiConfetti = window.confetti;
    Date.now = function () { return t; };
    window.scrollTo = function () {}; Element.prototype.scrollIntoView = function () {};
    if (vraiConfetti) window.confetti = function () {};
    var ok = 0;
    try {
      d.j.forEach(function (e) {
        t = e.t || (t + 5000);
        if (e.c) {
          var el = retrouver(e.c);
          if (el && !el.disabled) { el.click(); ok++; journal.push(e); }
        } else if (typeof e.s === 'number') {
          var s = document.querySelectorAll('select')[e.s];
          if (s) { s.value = e.v; s.dispatchEvent(new Event('change', { bubbles: true })); ok++; journal.push(e); }
        }
      });
    } catch (err) { console.warn('Reprise CEB', err); }
    Date.now = vraiNow; window.scrollTo = vraiScrollTo; Element.prototype.scrollIntoView = vraiSIV;
    if (vraiConfetti) window.confetti = vraiConfetti;
    rejeu = false;
    if (estFini()) { effacer(); return; }        // ne devrait pas arriver : l'épreuve était finie
    ecrire(journal);
    if (ok) bandeau();
    try { window.scrollTo(0, 0); } catch (e) {}
  }

  function bandeau() {
    var b = document.createElement('div');
    b.setAttribute('role', 'status');
    b.style.cssText = 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:9999;background:#1c2752;color:#fff;' +
      'border-radius:14px;padding:10px 14px;font:600 15px/1.3 system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.25);' +
      'display:flex;gap:12px;align-items:center;max-width:calc(100vw - 24px)';
    b.innerHTML = '<span>▶️ Tu reprends là où tu t\'étais arrêté.</span>';
    var r = document.createElement('button');
    r.textContent = 'Tout recommencer';
    r.style.cssText = 'background:#fff;color:#1c2752;border:none;border-radius:10px;padding:6px 10px;font:700 14px system-ui,sans-serif;cursor:pointer;white-space:nowrap';
    r.addEventListener('click', function () { effacer(); location.reload(); });
    var x = document.createElement('button');
    x.textContent = '✕'; x.setAttribute('aria-label', 'Fermer');
    x.style.cssText = 'background:none;color:#fff;border:none;font:700 16px system-ui;cursor:pointer;padding:2px 4px';
    x.addEventListener('click', function () { b.remove(); });
    b.appendChild(r); b.appendChild(x);
    document.body.appendChild(b);
    setTimeout(function () { if (b.parentNode) b.remove(); }, 12000);
  }

  function demarrer() { var d = lire(); if (d) rejouer(d); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer);
  else demarrer();
})();
