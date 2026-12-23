# Inoffizielle Notenübersicht (PDF)

Der Knopf „Salvar visão geral em PDF“ öffnet den Druckdialog des Browsers. Dort lässt sich die Übersicht als PDF speichern oder drucken. Es gibt kein PDF-Paket, keinen neuen API-Pfad und keine Speicherung.

## Feste Regeln

- Jede gedruckte Seite trägt den Hinweis „Visão geral não oficial das notas. Não é um boletim nem um documento da escola.“ Er steht im wiederholten Tabellenkopf der Druckansicht. Demo-Ausgaben tragen zusätzlich „Dados fictícios“.
- Kein Schullogo, kein Siegel, keine Unterschrift und keine Aussage über Bestehen.
- Der Durchschnitt kommt unverändert aus `calculation`. `overview.ts` rechnet nicht nach.
- E-Mail, Name, interne IDs sowie simulierte und berechnete Zeilen gehören nicht in die Übersicht. Eine importierte Gesamtnote steht getrennt außerhalb der Rechnung.
- Vorläufige Ergebnisse, offene Leistungen, persönliche Anpassungen und Konflikte bleiben sichtbar.

## Umfang und Grenzen

Eine Übersicht enthält alle nicht archivierten Fächer eines Zeitraums: zuerst die Durchschnitte je Fach, danach die Leistungen. Fächer ohne Noten bleiben in der Liste sichtbar. Einen fächerübergreifenden Durchschnitt gibt es nicht, weil keine Schulregel dafür bestätigt ist. Lässt sich ein Fach nicht laden, entsteht kein PDF. Bei nur einem Fach bleibt das bisherige Blatt. Die Demo bildet die alte Prototyp-Rechnung mit fiktiven Daten ab.

Eine gespeicherte Datei liegt außerhalb der App. Abmelden und Löschen entfernen sie nicht; der Text am Knopf weist darauf hin. Ein PDF ist nachträglich veränderbar, der Hinweis schützt deshalb vor Verwechslung, nicht vor Fälschung.

Die Druckansicht wird nur während des Druckens eingefügt. Sperrt sich die Sitzung, verschwindet auch sie. Automatisch geprüft ist nur Chromium/Edge; Firefox, Safari und der Druckdialog auf Android sind nicht geprüft.

Druckt jemand das Noten-Center direkt mit Strg+P, entsteht ein Ausdruck der normalen Seite ohne diesen Hinweis und mit der angezeigten E-Mail. Das war schon vorher so; ob auch dieser Weg eine Kennzeichnung braucht, ist noch nicht entschieden.
