# Notensimulation: Mathematischer Nachweis

Grundlage: `calculateGrading` in `src/modules/grades/engine.ts` auf `main` `6cf887a`. Die Engine bleibt unverändert.

## 1. Was die Engine rechnet

Für jede Gruppe *j* gibt es zwei Modi. Im Kategorienmodus ist eine Gruppe eine Kategorie mit dem Anteil *p_j* (0–100). Im direkten Modus gibt es genau eine Gruppe mit *p = 100*.

Die Engine bildet über die **bewerteten** Einträge *i* der Gruppe (Note *v_i* ≠ null, Gewicht *w_i* > 0) diese Größen. Alle Werte stehen in ganzzahligen Einheiten von 10⁻⁴:

- *W_j = Σ v_i·w_i*
- *V_j = Σ w_i*

Daraus ergeben sich:

- **Summe** *T = Σ_{j: V_j>0, p_j>0} W_j·p_j / V_j*
- **Einbezogener Anteil** *I = Σ_{j: p_j≠0, V_j>0} p_j*
- **Ergebnis** *A = round_d(T / I)*

Dabei ist `round_d` die Rundung „half away from zero“ auf *d* = `rounding.places` (0–4) Stellen. Die Rechnung läuft exakt mit Brüchen (`BigInt`).

Der **Zustand** ist:
- `complete`, wenn keine Probleme vorliegen, *I* = 100 % ist und keine aktive Gruppe offene Einträge hat,
- sonst `provisional`, wenn `allowProvisional` gesetzt ist und *I* > 0,
- sonst `unavailable` (kein Durchschnitt).

## 2. Linearität in einer simulierten Note

Wir halten alle Einträge fest und variieren eine Note *x* in genau einem Platz *s*. Der Platz liegt in Gruppe *k*, hat das Gewicht *w_s* > 0 und ist bewertet, also *x* ≠ null und *x* in der Skala.

- *V_k = V_k⁰ + w_s* hängt nicht von *x* ab, und es gilt *V_k* > 0.
- *W_k = W_k⁰ + w_s·x* ist affin in *x*.
- Ob Gruppe *k* zu *I* zählt, hängt nur davon ab, ob *V_k* > 0 ist. Das gilt für jedes bewertete *x*, also ist *I* konstant.
- Die übrigen Gruppen hängen nicht von *x* ab.

Damit gilt:

**T(x)/I = c + m·x mit m = p_k·w_s / (V_k·I) ≥ 0.**

Der ungerundete Durchschnitt ist also **affin (linear) mit nicht-negativer Steigung** in *x*. Die Steigung ist genau dann 0, wenn *p_k* = 0 ist (Kategorie mit 0 %).

**Der Zustand hängt nicht von *x* ab.** Für jedes *x*, das die Prüfung der Eingaben besteht (4 Nachkommastellen, innerhalb der Skala), entsteht kein neues Problem. Die Zahl offener Einträge ändert sich nicht, weil der Platz bewertet ist, und *I* ist konstant (siehe oben). Für alle zulässigen *x* liefert die Engine also denselben Zustand.

**Rundung:** `round_d` ist monoton nicht fallend. Dann ist auch *A(x) = round_d(c + m·x)* monoton nicht fallend, aber **nicht** linear: Es ist eine Treppenfunktion.

**Ausnahme, bewusst ausgeschlossen:** Der Übergang „Platz offen“ → „Platz bewertet“ ist **nicht** Teil dieser Geraden. Bei einer bisher leeren Kategorie springt *I*, und bei offenen Einträgen kann der Zustand von `provisional` auf `complete` wechseln. Deshalb unterscheidet die Simulation strikt diese drei Werte:

1. **Aktueller Durchschnitt:** nur echte Daten.
2. **Szenario-Durchschnitt:** echte Daten plus alle anderen hypothetischen Noten. Der gesuchte Platz bleibt offen.
3. **Durchschnitt mit Platz = x:** Szenario plus der gesuchte Platz, bewertet mit *x*.

Die Zielsuche vergleicht nur Werte der Art 3.

## 3. Zulässige Noten und Suche

- Laut API-Vertrag ist eine Note eine Zahl mit höchstens **4 Nachkommastellen** (`decimal`) innerhalb der Skala der Bewertung. Das Formular im Noten-Center nutzt `step="0.0001"`.
- Die Suche läuft auf dem Gitter *G = {min + k·step}* mit *k* = 0 … ⌊(max − min)/step⌋. Gerechnet wird in ganzen Einheiten von 10⁻⁴. **Der Schritt muss den zulässigen Notenschritten entsprechen. Er ist keine Designentscheidung.** Der API-Vertrag erlaubt heute jede Note mit 4 Nachkommastellen, und das Profil hat noch kein Feld für einen schulspezifischen Schritt. Gültig ist deshalb heute 0,0001 (Standard). Vergibt eine Schule nur gröbere Noten (z. B. 0,1 oder 0,5), muss dieser Schritt aus den bestätigten Schulregeln im Profil kommen. Das erfordert eine eigene, freizugebende Vertrags- und Datenbankänderung. Der Schritt muss ein Vielfaches von 0,0001 sein.
- **Ziel erreicht** heißt: *A(x)* ≥ Ziel. Verglichen wird der **gerundete** Wert, den die App anzeigt.

**Satz.** Weil *A* auf *G* monoton nicht fallend ist, ist das Prädikat *P(x) = [A(x) ≥ Ziel]* monoton: Gilt *P(x)*, dann gilt *P(y)* für alle *y* ≥ *x*. Daraus folgen drei Fälle:

- Gilt *P(min)*, dann ist das Ziel **schon mit der Mindestnote erreicht**.
- Gilt ¬*P(max_G)*, dann ist es **unmöglich**. Der beste erreichbare Wert ist *A(max_G)*.
- Sonst gibt es genau ein kleinstes *g ∈ G* mit *P(g)*, und für *g − step* gilt ¬*P*. Die binäre Suche über *k* findet dieses *g* in ⌈log₂ |G|⌉ Schritten. Bei der Skala 0–10 und dem Schritt 0,0001 sind das höchstens 17 Schritte.

Die Suche **ruft für jeden Kandidaten die unveränderte Engine auf**. Die Linearität wird nur für die Monotonie gebraucht, nicht für eine eigene Formel. Das Ergebnis stimmt dadurch immer mit dem überein, was die App für diese Note anzeigen würde.

## 4. Randfälle

| Fall | Verhalten |
|---|---|
| Kategorie mit 0 % | Steigung 0. Das Ergebnis lautet „schon erreicht“ oder „unmöglich“, nie „nötige Note“. |
| Platz in bisher leerer Kategorie | erlaubt. *I* ist für alle bewerteten *x* konstant (Abschnitt 2). |
| Gewicht des Platzes 0 | unzulässig, wie in der API (`gradeWeight` > 0) |
| Gewicht fehlt | nur mit `missingWeight: equal` (zählt als 1). Sonst ist der Zustand `unavailable`. |
| Andere offene Einträge | Mit `allowProvisional` ist das Ergebnis vorläufig und so gekennzeichnet. Ohne `allowProvisional` gibt es `unavailable` mit dem Grund `other_pending`, bis die anderen Plätze hypothetisch gefüllt sind. |
| Ziel außerhalb der Profilskala oder mit mehr als 4 Stellen | unzulässig (`invalid_target`) |
| max − min kein Vielfaches von step | Der größte Gitterpunkt liegt unter max. Er wird als bester Wert angegeben. |
| Profilfehler (Summe ≠ 100 %, Skala fehlt …) | `unavailable` mit den Problemen der Engine |

## 5. Testnachweis

Siehe `src/modules/grades/simulation.test.ts`:
- Für jedes gefundene *g* gilt: *A(g)* ≥ Ziel und *A(g − step)* < Ziel.
- Ein Vergleich gegen eine vollständige Brute-Force-Suche über alle Gitterpunkte, über viele zufällige, reproduzierbar erzeugte Profile, Gewichte, Rundungsstellen und Schritte.
- Gezielte Fälle für jede Zeile der Tabelle in Abschnitt 4.
