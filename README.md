# Energiefluss Dashboard Card

Eine eigenständige deutschsprachige Lovelace-Karte für Home Assistant. Sie liest die Stromquellen und Geräte aus den Energie-Einstellungen und zeigt den aktuellen Energiefluss sowie die heutigen Werte für Hausverbrauch, Netzbezug, Netzeinspeisung, PV-Produktion und Nettostromkosten. Die Darstellung passt sich an die Zahl sichtbarer Verbraucher und die Bildschirmgröße an.

## Installation über den Marketplace

Öffne in Home Assistant **Einstellungen → Marketplace → Über Link hinzufügen**. Gib `https://github.com/Maverick3008/ha-energiefluss-dashboard-card` ein, wähle den Typ **Dashboard** und installiere die Karte. Lade das Dashboard neu und füge **Energiefluss Dashboard** hinzu. Die Schwellenwerte für W und kWh lassen sich im visuellen Karteneditor einstellen.

## Manuelle Installation

1. Kopiere `energiefluss-dashboard-card.js` nach `/config/www/`.
2. Öffne in Home Assistant **Einstellungen → Dashboards → Ressourcen**. Registriere `/local/energiefluss-dashboard-card.js?v=1` als **JavaScript-Modul**.
3. Lade das Dashboard neu und füge eine manuelle Karte mit folgender Konfiguration hinzu.

```yaml
type: custom:energiefluss-dashboard-card
title: Energiefluss
threshold: 5
threshold_kwh: 0.10
```

## Verbraucheransicht

Mit **Live · W** zeigt die Karte die momentane Leistung und verwendet den eingestellten Schwellenwert. **Heute · kWh** zeigt Verbraucher ab dem eingestellten kWh-Schwellenwert (Standard 0,10 kWh) mit ihrem jeweiligen Tagesverbrauch laut Recorder seit Mitternacht in der Home-Assistant-Zeitzone. Fehlende Statistikwerte erscheinen als Strich. In der Tagesansicht zeigen PV die erzeugte Energie und Home den Hausverbrauch. Das Stromnetz zeigt Bezug und Einspeisung getrennt, die Batterie Entladung und Ladung. Die Daten stammen aus den im Energie-Dashboard konfigurierten Zählern. Beim Öffnen startet die Karte in der Live-Ansicht.

### Nicht erfasster Verbrauch

Der graue Kreis rechts neben Home zeigt den Hausverbrauch abzüglich der erfassten Geräte, live in W oder seit Mitternacht in kWh. Auch ausgeblendete Kleinverbraucher zählen zur erfassten Summe. Ein Unterzähler, dessen übergeordneter Gerätezähler ebenfalls konfiguriert ist, wird nur über diesen berücksichtigt. Fehlt ein benötigter Messwert, erscheint ein Strich. Negative Differenzen werden als null angezeigt.

Die Punkte auf aktiven Leitungen haben einen größeren Abstand. Ihre Geschwindigkeit richtet sich im Live-Modus nach dem Anteil der jeweiligen Leistung am Hausverbrauch. In der Tagesansicht ruhen die Leitungen.

## Anzeige und Bedienung ab Version 0.15

- **Strommix:** In der Live-Ansicht zeigt ein farbiger Ring um „Hausverbrauch“ die Anteile der Stromquellen, wenn sich diese aus den aktuellen Leistungen eindeutig ableiten lassen.
- **Batterie:** Bei bekanntem Ladezustand füllt sich der Batteriekreis von unten entsprechend dem Prozentwert.
- **Einschaltimpuls:** Steigt ein Verbraucher ausgehend von weniger als 100 W um mindestens 500 W, leuchtet sein Kreis in der Live-Ansicht kurz auf.
- **Leistungsverlauf:** Tippe auf einen Verbraucher mit Leistungssensor. Unter dem Diagramm erscheint sein Verlauf für die 30 Minuten vor dem Öffnen. Über „Entitätsdetails“ gelangst du zur Home-Assistant-Detailansicht.
- **Tagesanteile:** Tippe unter „Heute · kWh“ auf „Hausverbrauch“, um die Anteile der sichtbaren Verbraucher und von „Nicht erfasst“ am Tagesverbrauch einzublenden. Ein zweiter Tipp blendet sie aus.

## Sensoren und Tageswerte

Die Karte liest die Energie-Einstellungen ungefähr einmal pro Minute neu. Hinterlege für Geräte im Energie-Dashboard einen Leistungssensor in W oder kW. Bei weniger als 5 W blendet die Karte den Verbraucher aus. Der Schwellenwert ist einstellbar. Fehlende Live-Werte werden mit einem Strich dargestellt. Die Entitätsdetails sind über den Gerätekreis erreichbar, bei Geräten mit Leistungssensor über den geöffneten Verlauf.

Die Tagesübersicht enthält auch Batterieladung und -entladung. Der Kartenkopf zeigt den heutigen Durchschnittspreis je bezogener kWh aus den Bezugskosten einschließlich konfigurierter Tagesanpassung.

Die Tageswerte stammen aus den Recorder-Statistiken seit Mitternacht in der Home-Assistant-Zeitzone und können den Live-Werten etwas hinterherlaufen. Für die Kostenanzeige muss im Energie-Dashboard eine Kostenerfassung für den Netzbezug eingerichtet sein. Konfigurierte Einspeiseerlöse werden abgezogen.

## Fahrzeug im Energiefluss

Wähle im visuellen Karteneditor unter **Fahrzeug-Verbraucher** den Ladeverbraucher aus dem Energie-Dashboard aus. Die Standardgrafik ist eine Kombi-Silhouette. Für ein eigenes freigestelltes Foto lege beispielsweise `cupra.png` in `/config/www/` ab und trage `/local/cupra.png` als Fahrzeugbild ein. Ein optionaler Ladestand-Sensor mit Prozentwert aktiviert den Ladebalken.

Die Live-Ansicht zeigt die Ladeleistung, die Tagesansicht die heute geladene Energie. Die bestehenden W- und kWh-Schwellen gelten auch für das Fahrzeug. Ein Tipp öffnet bei vorhandenem Leistungssensor den Verlauf. In YAML heißen die drei Optionen `vehicle_meter` (Statistik-ID des Geräte-Energiezählers), `vehicle_image` und `vehicle_soc`.

## Strommix im Hausverbrauchskreis

Der kräftige Ring und die fett gedruckten Quellen im Kreis verwenden dieselben Farben. Die Prozentwerte beziehen sich auf den Hausverbrauch. „Live · W“ zeigt den aktuellen Strommix. „Heute · kWh“ zeigt den Tagesmix seit Mitternacht in der Home-Assistant-Zeitzone. Dafür zieht die Karte je 5-Minuten-Intervall Einspeisung und Batterieladung von der zugeführten Energie ab und summiert den auf jede Quelle entfallenden Hausverbrauch. Netz, PV und Batterie behalten feste Zeilen. Bei gleichzeitiger Einspeisung oder Batterieladung mit mehreren aktiven Quellen verteilt die Karte den Hausverbrauch proportional zu den Leistungen (live) bzw. Energiemengen (Tagesmix) der Quellen. Das Zeichen ≈ kennzeichnet diese Schätzung. Bei fehlenden oder widersprüchlichen Messdaten erscheinen Striche. Die Zahl über dem Mix zeigt je nach Ansicht die aktuelle Leistung oder den Tagesverbrauch.

## Gerätesymbole und Sensorsuche

Im visuellen Karteneditor unter **Verbraucher anpassen** das Dropdown öffnen und einen der im Energie-Dashboard konfigurierten Verbraucher auswählen. Das Suchfeld darüber filtert nach Name oder Sensor-ID. Über **Gerätesymbol** öffnet sich die Home-Assistant-Symbolsuche. Für die Waschmaschine etwa `mdi:washing-machine` wählen. Das Icon erscheint über dem Gerätenamen in der Live- und Tagesansicht. Durch Leeren der Auswahl lässt es sich entfernen.

**Abweichender Leistungssensor** und **Ladestand-Sensor** unterstützen die Entitätssuche nach Namen oder ID. Die Fahrzeuganzeige verwendet weiterhin das gewählte Fahrzeugbild. In YAML ordnet `device_icons` jedem Geräte-Energiezähler sein Symbol zu, analog zu `power_overrides`.

## Optionale Anpassungen

- `power_overrides` ordnet einem Energiezähler einen abweichenden Leistungssensor zu.
- `colors` ordnet dem Energiezähler eines Geräts eine feste Farbe zu.
- `battery_soc` ordnet dem Entladezähler einer Batterie einen Ladezustandssensor zu, wenn dieser im Energie-Dashboard fehlt.
- `export_price_entity` setzt einen separaten Sensor für die Anzeige des aktuellen Einspeisetarifs.

Beispiel mit Platzhaltern:

```yaml
type: custom:energiefluss-dashboard-card
threshold: 5
power_overrides:
  sensor.beispiel_energie: sensor.beispiel_leistung
colors:
  sensor.beispiel_energie: "#51ACFF"
battery_soc:
  sensor.beispiel_entladung: sensor.beispiel_ladezustand
```

## Aktualisieren

Bei Installation über den Marketplace installiere das angebotene Update und lade das Dashboard neu. Bei manueller Installation ersetze die JS-Datei und erhöhe die Versionsnummer in der Ressourcen-URL, damit der Browser die neue Version lädt.

## Lizenz

Dieses Projekt steht unter der [MIT-Lizenz](LICENSE).
